# Handoff: Satellite field-of-view counter

*State as of 2026-12-26 · branch `main` · 28 commits · 73 tests passing*

This document is for whoever picks up this project next. It covers what
exists, how it fits together, the decisions behind it, what's known to be
weak, and what to do next. The [README](README.md) covers day-to-day use.
The original goals are in `Satellite field-of-view counter build plan.pdf`.

---

## 1. What the app does

Given an observer's location, a sky target (e.g. M42), a field of view
(a circle, or a camera's actual rotated frame), and a time window, it
lists every satellite that crosses that field, with entry/exit times, and
counts unique satellites and crossings. It's aimed at astrophotographers
planning a night: "how many satellite trails will hit my M42 frames
between 7 and 11 pm?"

It works two ways:
- **Command line:** `uv run satfov ...`
- **Web app:** `uv run satfov-web`, a React site on http://127.0.0.1:8000,
  backed by a FastAPI server.

## 2. Quick start

```bash
cd space
uv sync                     # Python env (uv manages Python 3.12 + deps)
uv run pytest -q            # 73 tests, ~25 s, offline
uv run satfov-web           # builds the React app on first run, serves on :8000
uv run satfov --lat 43.65 --lon -79.38 --target M42 \
  --camera "ASI2600MC Pro" --focal-mm 250 --angle 90 \
  --start 2026-12-24T19:00-05:00 --end 2026-12-24T23:00-05:00
```

You need uv, plus Node/npm for the web build. The first run downloads
the CelesTrak `active` catalog (~17,000 objects) into `data/cache/`.

## 3. Status against the build plan

| Plan stage | Status |
|---|---|
| 1. Script counting crossings for a circular field | ✅ Done |
| 2. Faster two-pass search + tests | ⚠️ Two-pass search and tests done; **speed-up of the fine pass not done** |
| 3. Web form and results table | ✅ Done (React + FastAPI) |
| 4. Sky chart, visibility filter, camera rectangle | ✅ Camera rectangle done; ❌ sunlit/visibility filter and sky chart not done |
| Extra: named targets (OpenNGC), night plans, camera database, FOV calculator | ✅ Done |
| Extra: deployment | ❌ Not started; options researched (see §9) |

## 4. Repository layout

```
satfov/
  catalog.py     CelesTrak OMM download (2 h min refresh), on-disk cache, load into SGP4
  geometry.py    Time (UTC/UT1/leap seconds), TEME→ITRF, Observer, AzEl/RaDec pointing + frame axes
  fields.py      CircleField, RectField (gnomonic rotated rectangle)
  search.py      Core two-pass crossing search
  targets.py     OpenNGC lookup + type-ahead search
  session.py     Per-target search with above-horizon trimming; CSV night-plan loader
  fov.py         FOV calculator (imaging, visual, sampling advice)
  equipment.py   Camera/telescope/reducer CSV loader + fuzzy lookup, user overrides
  rig.py         Camera + optics → RectField; framing note
  __main__.py    CLI (`satfov`)
  web.py         FastAPI app + static serving + auto front-end build (`satfov-web`)
  data/openngc/      OpenNGC NGC.csv + addendum.csv (CC BY-SA 4.0)
  data/equipment/    cameras.csv (97 ZWO/QHY/Player One models, one source URL per row)
web/              React (Vite) front end; builds into satfov/web_dist (git-ignored)
tests/            pytest; tests/data/stations.json is a fixed orbit snapshot
examples/         night.csv (circles), night_camera.csv (camera frames)
```

## 5. How the core search works (`search.py`)

1. **Coarse pass**, 30 s steps, all satellites, batched with
   `SatrecArray`. For each satellite it measures the distance **in km**
   to the field-of-view cone. A satellite is a candidate if that distance
   is ≤ (speed bound × half step × 1.05 + 1 km). The speed bound is
   |v_TEME| + ω⊕·r_xy, plus ω⊕·range when the pointing tracks the sky.
   Rectangles use their circumscribed circle in this pass. *Why km, not
   degrees:* orbital speed is nearly constant, but angular speed peaks at
   the zenith, so an angular margin would have to suit the worst case
   everywhere.
2. **Fine pass**, 1 s steps, candidates only. It samples
   `h(t) = max(field_outsideness, min_el − elevation)`, where h < 0 means
   inside. Sign changes are bisected to 1 ms. Shallow local minima get a
   golden-section search so grazing crossings between samples aren't
   missed.
3. **Above-horizon trimming** (`session.py`): for named targets and
   RA/Dec, the window is first cut to the times the target is above
   `min_el`, so no work is spent while it's down.

**Frames:** SGP4 TEME → ITRF uses GMST 1982 at UT1, the same as
Skyfield; it matches Skyfield to ~1e-11°. Polar motion and annual
aberration (≤ 20″) are ignored.

**Rectangle orientation** (`fields.py`, `geometry.frame_axes`):
- **RA/Dec:** `angle` is the position angle of the image's *up* edge from
  J2000 north through east, the convention plate solvers report.
- **Alt-az:** from the direction towards the zenith, turning towards
  increasing azimuth.
- **Poles and the zenith:** fallbacks are in place for both.

## 6. How correctness is checked

- **Look angles** against Skyfield.
- **Zenith field** against Skyfield's `find_events` rise/set times (< 0.5 s).
- **Narrow circles and rotated rectangles** (alt-az and RA/Dec, several
  angles, across azimuth 0°) against a **brute-force 0.1 s scan**.
- **Above-horizon trimming** gives the same crossings as a full-window
  search.
- **CLI and API** end-to-end, including error paths.
- **Web UI:** checked manually in headless Chrome via Playwright, in
  light and dark mode. There's no automated UI test in the repo; the
  script used was throwaway.

Tests use `tests/data/stations.json` (17 objects) so they're offline and
deterministic. **If you change the search, run the brute-force tests.**
They're the real safety net.

## 7. Data sources and licensing

| Data | Source | Licence / terms | Notes |
|---|---|---|---|
| Orbits | CelesTrak GP API, OMM JSON, group `active` | Public; asks for ≤ 1 download per 2 h | Cache enforces this. `active` has **no debris or rocket bodies**. |
| Deep-sky objects | OpenNGC (Mattia Verga) | **CC BY-SA 4.0: attribution required** | Credited in README and CLI help. **Not yet credited on the web page.** |
| Cameras | ZWO, QHYCCD (via qhyccd.cn), Player One spec pages/manuals | Facts from manufacturers | `source_url` on every row. |

**Do not** import equipment data from astronomy.tools or similar sites.
Their database belongs to First Light Optics under UK law, which includes
a database right protecting compilations. All equipment data was
deliberately taken from manufacturers' own pages.

## 8. Gotchas

- **Times without an offset are UTC** in the CLI and night plans. A user
  in Toronto typing `19:00` gets 2 pm local. The web app avoids this by
  using the browser's time zone. A `--tz` option for the CLI is proposed
  but not built.
- **Skyfield leap seconds:** building a Skyfield `Time` from huge offsets
  from 1970 applies 1970's leap-second count. `Times.from_unix` anchors
  on the batch's own date. Don't "simplify" this back.
- **Corporate TLS proxy (Zscaler)** on the original dev machine: Python
  uses `truststore` (OS cert store), and uv uses `system-certs = true`.
  qhyccd.com is blocked there, which is why QHY data came from qhyccd.cn.
- The **dev machine** has `NODE_TLS_REJECT_UNAUTHORIZED=0` set
  globally. This was flagged to the owner as insecure;
  `NODE_OPTIONS=--use-system-ca` is the safer alternative.
- **Docked modules** (Poisk, Soyuz, Progress at the ISS) count as separate
  satellites.
- **Geostationary satellites** show up in wide frames near the celestial
  equator (e.g. M42 from 43°N) and stay in frame for minutes. This is
  correct, not a bug.
- **QHY533** is listed at 3008×3028 (includes masked pixels), so its
  field is ~0.7% too tall. QHY294M Pro is in 11.7 MP mode and ASI294MM
  Pro in 47 MP mode.
- **`--min-el` defaults to 0°.** Imagers usually want 15–30°. The owner
  accepted 0° as the default for now.
- **`max_hours` is client-supplied in the web API** (default 7).
  **Must be capped server-side before any public deployment** (see §9).

## 9. Deployment: researched, not started

The owner's WordPress site is on **shared hosting**, which can't run this
Python app (no long-running processes, CPU limits, compiled packages). The
plan is to host the app elsewhere and **embed it in a WordPress page with
an iframe**.

Two routes were discussed. **No decision has been made yet.**

**A. Fly.io (or Render/Railway), ~$5–10/month, about 1 day of work.**
Docker image (Node build stage → Python/uv runtime), persistent volume
for `data/cache`, `sats.<domain>` subdomain, iframe in WordPress.
Required first:
1. Server-side caps on window length and target count.
2. Rate limiting.
3. 2–4 uvicorn workers.
4. `?embed=1` mode: hide the header, auto-resize the iframe via
   `postMessage`, and allow only the owner's domain to frame it
   (`frame-ancestors`).
5. An OpenNGC credit footer.
6. Dockerfile, `fly.toml`, and README steps.

**B. GitHub Pages (free, no server), about 3–5 days of work.**
The search moves into the browser:
- **Search:** port `search.py`/`fields.py`/the trimming to JavaScript
  with `satellite.js` (v6+ reads OMM), and run it in a Web Worker.
- **Data:** a GitHub Action fetches CelesTrak every 2–4 h and publishes
  the catalog (7.7 MB, **1.1 MB gzipped**). OpenNGC is converted to
  compact JSON.
- **Testing:** the Python implementation becomes the reference, with
  tests comparing JS and Python crossings on the fixture.
- **Benchmark (Node, single thread):** 17,001 satellites × 7 h at 30 s
  = 14.3 M propagations in **4.8 s** (0.33 µs each), so a 7 h target
  should take a few seconds on desktop and be slower on phones. Not
  yet measured in a browser or with the coordinate transforms included.
- **Repository visibility:** free Pages needs a public repo, and the
  owner must decide whether the build plan PDF goes public.

**Open questions for the owner:** which route, their GitHub username (B)
or WordPress domain (A, for `frame-ancestors`), and whether the repo can
be public.

## 10. Suggested next steps (in priority order)

1. **Pick a deployment route** (§9) and do its security prerequisites
   first. For route A they're mandatory; route B makes them unnecessary.
2. **Sunlit / visibility filter:** count only crossings where the
   satellite is in sunlight and the observer's sky is dark (Sun below a
   chosen altitude). Skyfield's `is_sunlit` can be the reference. This
   matters most to users, because shadowed satellites leave no trail.
3. **Speed up the fine pass**, which takes ~60% of the runtime. Options:
   batch fine-pass evaluation across candidates instead of per satellite,
   cut Skyfield `Time` construction in `_Evaluator` (it builds one per
   bisection step), and tighten the coarse margin. Today: 2–8 s per
   7 h target.
4. **`--tz` for the CLI** (e.g. `--tz America/Toronto`), with local times
   in and out.
5. **Show the OpenNGC credit on the web page** (licence requirement).
6. **More catalog coverage:** CelesTrak supplemental GP for Starlink
   (more accurate), and debris/rocket bodies (may need Space-Track).
7. **Smaller items:** framing check that uses the object's position
   angle; more cameras (Atik, Moravian, ToupTek, DSLR/mirrorless); a
   scope list if wanted (the owner said scopes weren't needed, since
   focal length is entered directly); an automated Playwright UI test.

## 11. Working conventions agreed with the owner

- **Commit after every change**, in small descriptive commits. Commit
  messages end with a `Co-Authored-By` line.
- Don't use astronomy.tools or similar compiled databases as sources.
- Verify against independent references (Skyfield, brute force) rather
  than trusting new code.
