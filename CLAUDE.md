# satfov

An observing planner for astrophotographers and visual observers, live at
<https://tool.barrieastronomy.ca/>. The site (`web/`, React) runs entirely in the
browser. The Python package (`satfov/`) is the command line, the reference
satellite search and the local server. [README.md](README.md) covers use.
[HANDOFF.md](HANDOFF.md) dates from 26 December 2026 and is out of date in places.

**This repository is public.** Never commit personal details, observing locations
or per-frame results.

## Working with the owner

- Commit and push every change without asking. Pushing `main` deploys the live
  site, so say whether the deploy succeeded.
- No `Co-Authored-By` lines in commit messages.
- UI tidy-up goes page by page on `feature/ui-cleanup`. Push there so the owner
  can look first, and merge to `main` only when they ask. Bring the branch up to
  date with `main` before starting a page.
- Sky score work goes on `feature/weather-score`. Merge only when asked.
- The owner uses a Mac: check layout in Safari as well as Chrome.
- In the interface they want controls the same height and style, buttons that are
  easy to see, and things that don't move around the screen.

## Shared checkout

Copilot and other sessions work in the same folder and push to the same
repository, so the branch can change during a task.

- Run `git status -sb` and `git fetch` before committing or pushing.
- To work on a branch that isn't checked out, use
  `git worktree add --detach <temp folder> origin/<branch>` and push with
  `git push origin HEAD:<branch>`.
- Stage files by name. Running the site locally changes `data/cache/active.json`
  and `satfov/web_dist/` (some of it is committed, and stale). Leave those out.
- Before pushing a merge, compare it with what was tested:
  `git diff HEAD origin/<branch>`. `git checkout --ours` or `--theirs` replaces a
  whole file, and once silently dropped a button that way.

## Commands

```bash
uv run pytest -q          # about 130 tests, 2 minutes
uv run satfov-web         # http://127.0.0.1:8000, rebuilds if web/src changed
cd web && npx vite build --outDir <temp folder> --emptyOutDir    # check a build
```

- Don't run `npm run build` just to check: it writes into `satfov/web_dist`.
- A new worktree lacks ignored files. Link `web/node_modules` (without it the
  JavaScript tests are skipped) and copy `web/public/*.json` (without them a test
  build of the page is empty). Remove the link before `git worktree remove`.
- From a worktree, `<main checkout>/.venv/bin/python -m pytest -q -p no:cacheprovider`
  tests the worktree's code.

## Deploying

- `.github/workflows/pages.yml` runs on every push to `main` and every 3 hours.
  Watch it with `gh run list` and `gh run watch <id>`. It first downloads orbits
  from celestrak.org, which can time out: `gh run rerun <id> --failed`.
- `.github/workflows/weather-log.yml` lives on `main`, runs code from
  `feature/weather-score` and writes to the `weather-log` branch. Renaming or
  deleting that feature branch means editing the workflow.

## Code

- Imaging Targets and Visual Targets are one page, `Targets.jsx`, which picks
  `Tonight.jsx` or `Visual.jsx` by the "Plan for" switch. The two rankings are
  untouched by that: objects for both in `web/src/tonightCatalog.js`, imaging
  ranking in `planner.js`, visual in `visualPlanner.js` and `visualCatalog.js`,
  parts both share in `Gallery.jsx`. One stored setting, `satfov-target-mode`,
  drives both that switch and the Sky Explorer's "Opens"; `skyLinks.js` owns it.
  `#/tonight` and `#/visual` redirect to `#/targets?mode=…`.
- The tests load the planner and chart modules straight into Node
  (`tests/run_*.mjs`), so whatever those import needs `.js` on relative imports.
  `settings.js` leaves it off and can't be loaded there.
- The object catalogue is OpenNGC plus the Sharpless and Lynds bright nebulae
  (`satfov/data/nebulae/nebulae.csv`, made by `scripts/build_nebulae.py` from
  files downloaded by hand; see the NOTICE beside it). A row with `same_as` is a
  nebula OpenNGC already has, so it becomes another name for that object rather
  than a second copy. Neither catalogue gives a magnitude: don't invent one.
- The satellite search exists in Python and in `web/src/staticSearch.js`.
  `test_static_parity.py` checks that they agree.
- Before any sky score work, read `docs/weather-forecast-handoff.md` on
  `feature/weather-score`. The site has copies of the rule (`skyScore.js`,
  `blend.json`) that must be kept in step. The 2027 test rule is frozen from
  1 January 2027: don't edit it.

## Data and licences

- Keep the credits for OpenNGC and the star catalogues.
- The light pollution atlas is CC BY-NC, so the site must stay non-commercial.
- Don't take equipment data from astronomy.tools or similar compiled databases.

## Decisions already made

Don't undo these or propose them again unless the owner raises them.

- Star charts: one page per chart, shown as tabs; stars to magnitude 11 are
  enough; Letter paper by default. No "phase 3" (choosing several objects, a
  session sheet, a whole-sky chart).
- Well depth comes from the camera's sensor. There is no box for it.
- Targets: the All / Galaxies / Nebulae / Clusters selector comes before the
  Common / Less often / Rare tabs, and each way of observing remembers its own.
- The site opens on a Welcome page listing the tools. The tabs run in flow
  order, with Worth the drive?, Check my sub and Satellites under "More".
- Visual Targets: nebula scores count three quarters so galaxies and globulars
  come first; globulars are in Common; the Pleiades count as a cluster; the Moon
  and planets have their own section.
- The chosen target has one group of buttons at the top: satellite trails
  (imaging only), star charts, log this observation. The "Check satellite trails"
  link was removed on purpose.

## Checking the layout

There are no automated tests of the interface.

- Try widths from 360 to 1728 px. At 760 px and below the chosen target opens
  full screen.
- Safari draws drop-downs 22 px tall unless they have `appearance: none`. Setup
  page boxes are 36 px.
- A small Swift `WKWebView` program works as a Safari check: load the page, seed
  `localStorage`, run a script, take a snapshot. In a hidden window the fade-in
  never runs, so the target panel looks blank in the picture. That isn't a bug.

## Known and not yet fixed (1 January 2027)

- Imaging Targets can say "aim for about 0 h in total": `ImagingPlan.jsx` rounds
  to whole hours.
- 48 of the 97 listed cameras, and custom ones, have no well depth (`sensors.js`),
  so exposures aren't shortened to protect stars.
- The Satellites page still says "Aperture (mm, optional)" and hasn't been checked
  for uneven box heights in Safari.
