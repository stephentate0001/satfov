# Satellite field-of-view counter

Counts how many satellites cross a patch of sky, and when, for a given
location, pointing direction, field of view and time window. See
`Satellite field-of-view counter build plan.pdf` for the full plan.

**Status:** stage 1 plus named targets, night plans, camera frames and a
web app. Searches a circular field or a camera's rotated rectangular
frame, from the command line or a React web site.

## Getting around

The site opens on a **Welcome** page describing each tool, with the way on from
wherever you left off. The tabs follow the order you would use them:

| Tab | For |
| --- | --- |
| Setup | Where you observe from, and what with. Everything else reads it. |
| Map | Sky brightness anywhere, from the light pollution atlas. |
| Sky Explorer | Look at the sky itself, at any date and time. |
| Targets | What to point at, ranked for your nights. |
| Star charts | Printable charts for finding it by hand. |
| Target calendar | How much of a target each month usually gets done. |
| More ▾ | Worth the drive?, Check my sub, Satellites. |

## Targets

One page, two ways of observing, chosen by the **Plan for** switch in its
header and remembered between visits:

- **Imaging** ranks deep-sky targets for a camera, with sky-survey pictures from
  CDS hips2fits and an estimated imaging plan (filter times, sub length and
  count; see `web/src/schedule.js`). Its scoring, which uses rules of thumb, is
  in `web/src/planner.js`.
- **Visual** ranks them for an eyepiece, and adds the Moon and planets. Its
  scoring is in `web/src/visualPlanner.js`.

Both share the object list and popularity tiers in `web/src/tonightCatalog.js`,
the page around them (`web/src/Gallery.jsx`) and the night strip: you can limit
the hours and plan up to 14 nights, with an Open-Meteo cloud forecast for each.
Each way of observing remembers its own All / Galaxies / Nebulae / Clusters
choice. It all runs only in the browser. The older `#/tonight` and `#/visual`
addresses still work and open the right one.

Both carry all 110 Messier objects, so each turns up in its season.
Any that are up on your dates but have no place on the list are named above it:
those too low from your latitude for your altitude limit, which you can choose
to include, and those too faint for your equipment.

## Check my sub

Drop in one raw sub (16-bit FITS or uncompressed XISF) and a matching dark or
bias frame. It says whether the exposure was long enough to swamp read noise,
and compares the measured sky with what the planner expects. The files stay in
the browser. See `web/src/subStats.js`.

## Planning tools

- **Target calendar:** how much of a target each month usually gets done,
  allowing for past cloud (Open-Meteo archive).
- **Worth the drive?:** darker spots near you from the light pollution map,
  weighed against the drive.

See `web/src/season.js` and `web/src/darkSpots.js`.

## Star charts

Printable charts for finding an object by hand. Press **Star charts** on a target, in a
Sky Explorer pop-up, or search on the Star charts tab. Each object gets three charts, one
tab on screen and one page in print:

| Chart | Across | Stars to magnitude | Which way up |
| --- | --- | --- | --- |
| Where to look | 50° | 5.5 | As the sky looks, zenith up, with the horizon if in view |
| Finder | 12° | 8.5 | As your finder shows it, with Telrad rings and the finder field |
| Eyepiece | 2° or more | up to 11 | As your telescope shows it, with the eyepiece field |
| Camera frame (imaging) | 2° or more | 11 | North up, with your frame |

The chart time is the object's best time that night, and you can change it. Set
your finder, telescope view and paper (Letter or A4) on the Setup tab. Without a
location, the charts have north up. Any chart can be left out of printing.
**Print** opens the print window; **Download PDF** saves the same pages in one
press, as 300 dpi pictures.

Three extras can be switched on or off above the charts:

- **Milky Way** shading on the first two charts.
- **Double and variable stars** on the finder and eyepiece charts: a line through
  a star with the separation, or a ring with the magnitude range.
- **Star-hop route** (off to begin with): numbered steps from a naked-eye star to
  the target, drawn on the finder chart and written under it.

See [docs/star-charts-plan.md](docs/star-charts-plan.md) for the design.

Its data is committed in `web/public/stars`, made by
[scripts/build_chart_data.py](scripts/build_chart_data.py).

## Sky Explorer

A sky you can move, on the Sky Explorer tab. It shows the sky from your location
at any time from 1900 to 2100, worked out in the browser.

- Drag to look around. Scroll or pinch to zoom, from the whole sky to 1° across.
- More stars and deep-sky objects appear as you zoom in: stars to about magnitude
  5 on the whole sky and 11 close up, a little fewer on small screens.
- It also shows the Sun, the planets, the Moon with its phase, the Milky Way and
  the colour of the sky by day and in twilight.
- Point at anything to see what it is. Click or tap to keep the pop-up open, and
  press **Follow** in it to stay on that object as time passes.
- **Go to** finds a planet, a named star, a constellation or a deep-sky object.
- **Show** switches the lines, names, deep-sky objects, planets, Milky Way and
  daylight on and off. The Sharpless and Lynds nebulae have a switch each, so
  the wide nebulosity can be taken off without losing the rest.
- Set the date and time, step by an hour, day or month, or press **Play**.
- The page address records the view and the time, so it can be bookmarked. It
  does not record your location. Without one there is no horizon.

- Click or tap a deep-sky object, planet or the Moon and the pop-up offers
  **Open in Targets** and **Star charts**, which prints the charts for the time
  you are looking at. The **Opens** switch picks which way the target page
  opens, and is the same setting as its own **Plan for** switch.
- Opening the Targets page that way plans that one night and arrives with the
  object chosen. If it cannot plan it — too low, too faint, up only in
  daylight — it says which, and how high the object does get that night.
  **Back to tonight** returns to your usual list, and the browser's Back button
  returns to the same view of the sky.

## Setup

Needs [uv](https://docs.astral.sh/uv/) and, for the web site, Node.js/npm.

```bash
uv sync                 # creates .venv with everything
```

## Web app

```bash
uv run satfov-web       # then open http://127.0.0.1:8000
```

The page searches **in your browser** (the same method as the command line,
in [web/src/staticSearch.js](web/src/staticSearch.js)), so it can be hosted
as static files. The first run installs the front end's packages, downloads
orbits and builds it. Later runs rebuild only if `web/src` or the orbit data
changed (`--no-build` skips this, `--port`
changes the port). The site has:

- **Where you are:** latitude/longitude/altitude, or "Use my location"
  (asks your browser).
- **Field of view:** pick your camera (or enter any sensor), focal length,
  aperture, reducer/Barlow, binning, rotation and seeing. The field size,
  image scale and sampling advice update as you type. Or use a simple circle.
- **Targets:** one or more objects, each with its own start/end time in
  **your local time zone** (taken from the browser), optional rotation
  and minimum elevation. Object names autocomplete.
- **Results:** per target the framing check, totals, a picture of the
  satellite tracks across the field, crossings per 10 minutes, the target's
  elevation, and a sortable table of every crossing.

The form is remembered in your browser between visits.

For front-end development with hot reload, fetch orbits once (any run of
`satfov` does), then run `python3 scripts/build_static_data.py` and `npm run dev`
in `web/`, and open http://localhost:5173. The web build needs Node 20.19 or
newer.

### Deployment

[.github/workflows/pages.yml](.github/workflows/pages.yml) publishes the site
to GitHub Pages on every push to `main`, and every 3 hours to refresh the
orbits.

The server also still offers a JSON API (documented at
http://127.0.0.1:8000/docs) that the page no longer uses.

## Command line

```bash
# One object by name. The window defaults to 7 hours.
uv run satfov --lat 51.5 --lon -0.1 --target M27 --radius 1 \
    --start 2026-12-25T18:00

# Several objects sharing one window
uv run satfov --lat 51.5 --lon -0.1 \
    --target M27 --target "NGC 1272" --radius 1 --start 2026-12-25T18:00 --hours 5

# A night plan with a separate window for each target
uv run satfov --lat 51.5 --lon -0.1 --plan examples/night.csv --radius 1

# Your camera's actual frame instead of a circle
uv run satfov --lat 43.65 --lon -79.38 --target M42 \
    --camera "ASI2600MC Pro" --focal-mm 250 --aperture-mm 51 --angle 90 \
    --start 2026-12-24T19:00-05:00 --end 2026-12-24T23:00-05:00

# Fixed camera (azimuth/elevation) or raw RA/Dec (J2000, degrees)
uv run satfov --lat 51.5 --lon -0.1 --az 135 --el 40 --radius 5
uv run satfov --lat 51.5 --lon -0.1 --ra 84.05 --dec -1.2 --radius 1
```

Run `uv run satfov --help` for every option.

### Targets

Names are looked up in the bundled [OpenNGC](https://github.com/mattiaverga/OpenNGC)
catalog, with the Sharpless and Lynds bright nebulae alongside it: about 15,000
objects in all. Case and spaces don't matter:

| Form | Examples |
|---|---|
| Messier | `M27`, `M 27`, `Messier 27` |
| NGC / IC | `NGC 1272`, `ngc1272`, `IC 434` |
| Addendum | `C 9` (Caldwell), `B 33`, `Mel 22` |
| Cross-identifiers | `PGC 12384`, `UGC 2662`, `LBN 974` |
| Sharpless | `Sh2-101`, `Sh2 101`, `Sharpless 101` |
| Lynds bright nebulae | `LBN 552`, `lbn552` |
| Common names | `Dumbbell Nebula`, `Orion Nebula`, `Andromeda` |

The Sharpless and Lynds catalogues bring in about 1,270 nebulae that OpenNGC has
no number for, among them the narrowband targets that never got one: the Tulip,
Sh2-106, the Lobster Claw, the Flying Bat, the Spaghetti and Barnard's Loop.
Where a nebula is already in OpenNGC under an NGC or IC number, the Sharpless or
Lynds name is another way to ask for that object, not a second copy of it, so
`Sh2-275` gives the Rosette and `Sh2-155` the Cave. Neither catalogue gives a
magnitude, so the imaging list ranks them by the rule of thumb for their type,
as it does any other unlisted object, and the visual list says that it cannot
score them. See
[satfov/data/nebulae/NOTICE.md](satfov/data/nebulae/NOTICE.md).

Unknown names get "did you mean" suggestions. M102 isn't included,
because which object it refers to is disputed.

Each target is searched **only while it is above `--min-el`** (default 0°;
20–30° is typical for imaging). Time when it is lower is skipped, which
saves computing. The output shows when each target is up, its elevation
range, and the crossings in that time.

### Camera frames

Instead of `--radius`, describe your setup and the tool searches the exact
rectangle your sensor sees:

| Option | Meaning |
|---|---|
| `--camera NAME` | From the bundled list of 97 ZWO, QHY and Player One cameras, e.g. `"ASI2600MC Pro"`, `QHY268M`, `533` |
| `--sensor-px WxH --pixel-um N` | Any other camera, e.g. `--sensor-px 6000x4000 --pixel-um 3.9` |
| `--focal-mm` | Telescope or lens focal length (required) |
| `--aperture-mm` | Aperture, only used to show the f-ratio |
| `--reducer` | Reducer or Barlow factor, e.g. `0.8` or `2` |
| `--binning` | Camera binning (changes image scale, not the field) |
| `--angle` | Frame rotation in degrees (see below) |
| `--seeing` | Your typical seeing in arcsec, for sampling advice (default 2) |

The output shows the field size, image scale (″/px), whether that suits
your seeing, and whether the target fits in the frame (using OpenNGC
object sizes).

**Angle.** For targets and RA/Dec this is the position angle of the
image's *up* edge, measured from celestial north through east, the same
convention plate solvers such as ASTAP and PixInsight report. So you can
copy the rotation from a plate solve. For a fixed camera (`--az/--el`) it
is measured from the direction towards the zenith, turning towards
increasing azimuth.

If a camera name matches several models (e.g. `ASI2600` matches the MC
and MM), the tool lists them. To add or correct cameras, put a
`cameras.csv` with the same columns as
[satfov/data/equipment/cameras.csv](satfov/data/equipment/cameras.csv)
in `~/.satfov/equipment/` (or pass `--equipment-dir`). Your rows take
priority.

### Night plans

A CSV file with a row per target. All columns after `target,start,end`
are optional and fall back to the command line: `radius`, `min_el`, and
for camera frames `camera`, `focal_mm`, `reducer`, `binning` and `angle`.
Lines starting with `#` are ignored. See
[examples/night.csv](examples/night.csv) (circles) and
[examples/night_camera.csv](examples/night_camera.csv) (camera frames):

```csv
target,start,end,radius,min_el
M27,2026-12-25T17:30,2026-12-25T20:00,1.0,20
NGC 1272,2026-12-25T20:00,2026-12-26T01:00,0.5,30
Orion Nebula,2026-12-26T01:00,2026-12-26T05:00,,20
```

### Time windows

Times are UTC unless you include an offset, e.g. `2026-12-25T19:00-05:00`.
The default window is 7 hours (`--hours`), or set `--end`. Any single
window longer than `--max-hours` (default 7) is refused, to keep run times
predictable. Raise `--max-hours` if you need longer windows. In a night
plan the limit applies to each target's window, not the whole night.

The output lists the number of unique satellites and crossings for each
target and for the whole night, plus a table with entry and exit times,
closest approach to the field centre, azimuth/elevation, range and angular
speed. Use `--csv out.csv` to save every crossing.

### Sunlight

Each crossing is marked in the **Light** column as `lit`, `part` (it enters
or leaves Earth's shadow while in the field) or `shadow`. The summary counts
how many are sunlit, and how many are sunlit while your sky is dark: Sun at
or below `--sun-el` degrees (default -12). The CSV has `sunlit_fraction`
and `sun_el_deg`. All crossings are still listed.

Sunlit does not guarantee visible: brightness is not estimated. The web app
shows the same information and can list only sunlit crossings.

## Data

Orbits come from CelesTrak as OMM JSON (group `active` by default) and are
cached in `data/cache/`. The cache is never refreshed more often than every
2 hours, as CelesTrak requests. Use `--group stations`, `--group starlink`,
and so on, or `--omm file.json` for a local file.

HTTPS uses the operating system's certificate store (`truststore`), so
downloads work behind TLS-inspecting proxies without turning off
certificate checks.

## How it works

1. **Coarse pass** (30 s steps). Propagate all satellites with batched
   SGP4 and measure each one's distance **in km** from the field-of-view
   cone. A satellite is a candidate only if it could reach the cone within
   half a step at its current speed. Orbital speed is nearly constant, so
   this margin is safe at any elevation.
2. **Fine pass** (1 s steps) on candidates only. Bisect to find entry and
   exit to within 1 ms, and use golden-section search on shallow minima so
   brief grazing crossings aren't missed.

Camera frames use the smallest circle containing the rectangle for the
coarse pass. The fine pass projects each satellite onto the focal plane
(gnomonic projection, as a lens does) and tests it against the exact
rotated rectangle.

Frames: TEME to ITRF uses GMST 1982 at UT1, matching Skyfield. RA/Dec
pointing uses Skyfield's GCRS-to-ITRS rotation. Polar motion (~10 m) and
annual aberration (≤ 20″) are ignored.

## Tests

```bash
uv run pytest -q
```

`tests/test_static_parity.py` checks that the browser search agrees with the
Python one. It is skipped without Node 18+ and `web/node_modules`.

Tests use a fixed orbit snapshot (`tests/data/stations.json`), so they run
offline. They check results against Skyfield (look angles and rise/set
times) and against a brute-force scan every 0.1 s. Cases include fields
that straddle azimuth 0°, RA/Dec pointing, rotated camera rectangles,
and windows that start partway through a crossing.

## Known limits (stage 1)

- Speed: about 2–5 s per target for a 7-hour window on the full active
  catalog (less when the target is only up for part of it). About 60% of
  the time goes on the fine pass, so speeding that up is stage 2.
- `active` covers working satellites only, not debris or rocket bodies.
- Modules docked to a station (such as the ISS) are counted as separate
  objects.
- Shadowed crossings are marked but still counted. Penumbra is ignored, and
  satellite brightness is not estimated.
- Orbit data goes stale: the tool warns when data is more than 3 days old
  at the time of a crossing.
- Targets are fixed deep-sky objects. Planets, the Moon and comets
  aren't supported.
- Wide fields near the celestial equator (e.g. M42) catch geostationary
  satellites drifting through for minutes at a time. These are real.
- The framing check ignores the object's orientation (it compares long
  side with long side).
- The camera list covers ZWO, QHY and Player One only. QHY533 is listed
  at 3008×3028 (including masked pixels), so its field is about 0.7% too
  tall.

## Credits

Deep-sky object data: OpenNGC by Mattia Verga, CC BY-SA 4.0
([satfov/data/openngc/NOTICE.md](satfov/data/openngc/NOTICE.md)).

Nebulae: Sharpless, "A Catalogue of H II Regions" (*ApJS* **4**, 257, 1959) and
Lynds, "Catalogue of Bright Nebulae" (*ApJS* **12**, 163, 1965), both from NASA's
[HEASARC](https://heasarc.gsfc.nasa.gov/)
([satfov/data/nebulae/NOTICE.md](satfov/data/nebulae/NOTICE.md)).

Camera data: compiled from ZWO, QHYCCD and Player One's own published
specifications, with a source link per row
([satfov/data/equipment/NOTICE.md](satfov/data/equipment/NOTICE.md)).

Star charts: stars from [AT-HYG](https://github.com/astronexus/ATHYG-Database)
v3.2 (CC BY-SA 4.0), constellations and Milky Way from
[d3-celestial](https://github.com/ofrohn/d3-celestial) (BSD-3), double stars from
the [Washington Double Star Catalog](https://www.astro.gsu.edu/wds/) and variable
stars from the General Catalogue of Variable Stars (Samus et al. 2017)
([web/public/stars/NOTICE.md](web/public/stars/NOTICE.md)).

## Light pollution map

The Map tab uses the World Atlas of Artificial Night Sky Brightness (Falchi et al. 2016,
https://doi.org/10.5880/GFZ.1.4.2016.001, CC BY-NC 4.0), averaged to one arcminute by
`scripts/build_atlas.py`. Because of that licence the site must stay non-commercial.
Background map: OpenStreetMap. Place search and elevation: Open-Meteo.

## Visual targets

The Targets tab, set to Visual, ranks objects for looking through a telescope. The eye's
detection threshold follows A. Crumey, "Human contrast threshold and
astronomical visibility", MNRAS 442, 2600 (2014), arXiv:1405.4209. Nebula
surface brightness, cluster star magnitudes, filter gains and how rewarding each
object is are estimates (web/src/visualCatalog.js, web/src/visualPlanner.js).
