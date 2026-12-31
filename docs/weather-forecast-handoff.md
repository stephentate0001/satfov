# Sky score: handoff

Written 31 December 2026, last updated about 2 pm, for whoever picks this up next (a person or an AI agent) with no memory of the work.

## What this is

A single 0 to 100 "sky score" for a night at Barrie: the share of the dark hours expected to be clear. It blends free weather models, was fitted on 2024 and 2025 against cloud seen by the GOES-East satellite, and was tested on 2026.

It is **live** on the Imaging Targets and Visual Targets pages of [the site](https://tool.barrieastronomy.ca/). "How we created the score" opens [the report](weather-forecast-report.md), which is the full account. Read that first.

## State at the last update

- Live from `main` at `6df6d68`.
- The report was corrected after Copilot's review. Copilot's second round is answered at the end of [helpmegetbetter.md](../helpmegetbetter.md); Copilot has not seen that answer.
- All tests pass: 105 on `main`, 122 on `feature/weather-score`.
- The test rule for 2027 is frozen in [its own file](weather-forecast-2027-rule.md).
- The forecast logger has run once, started by hand. Its first scheduled run (31 December, 3:23 pm) was not yet due.

## Open items, most urgent first

| When | What | Detail |
| --- | --- | --- |
| Soon | Check that the logger runs | `gh run list --workflow weather-log.yml`. Expect one file a day on the `weather-log` branch. |
| After 60 logged nights (March 2027 at the soonest) | Measure the forecast a user sees in the afternoon | The largest untested assumption. No script yet. It passes if its error is below `best_match` and its mean lean is within 8 points; otherwise refit on short-lead data. |
| After 2027 ends | Run the 2027 rule | See below. Do not edit the rule from 1 January 2027. |
| Optional | Have someone else read the corrected report | Copilot has checked section 4.10 and the live labels, not the other corrections. |

## Where things are

| Branch | Holds |
| --- | --- |
| `main` | The live site: `web/src/skyScore.js` (the rule), `nights.js`, `Gallery.jsx` (score panel), `Report.jsx` (report overlay), `blend.json`; copies of the report and figures; the two workflows |
| `feature/weather-score` | Everything that builds and tests the score: `weather/`, `tests/test_weather_*.py`, `docs/weather-forecast-*`, `analysis/cloud_blend/`, `helpmegetbetter.md`. Stays open until the user asks for a merge |
| `weather-log` | Logged forecasts only |

Documents in `docs/`, all starting `weather-forecast-`: `report` (public), `plan`, `results`, `tables` (generated), `checks.txt` (generated), `independent-review` (Copilot's first review), `2027-rule` (frozen).

Not in the repository: `weather/cache/` (about 12 MB of downloads, on the original machine only) and the imaging sub-exposures. **The repository is public:** never commit per-frame results (`weather/cache/subs/frames.csv`), observing locations or personal details.

## Keep these in step

- After a refit, copy `weather/data/blend.json` to `web/src/blend.json` on `main`.
- Edit the report and figures on the feature branch, then on `main` run `git checkout feature/weather-score -- docs/weather-forecast-report.md docs/figures/weather`.
- The scoring rule is written three times: `weather/blend.py` with `score.py`, `web/src/skyScore.js`, and `as_live()` in `weather/checks.py`.
- `weather-log.yml` lives on `main` but runs code from `feature/weather-score`. Renaming, deleting or merging that branch means editing the workflow.

## How the live score works

- Within 200 km of Barrie, for tonight and six more nights. Elsewhere the site uses Open-Meteo's `best_match`, as before.
- Nights 1 and 2: eight models, weighted then calibrated. Nights 3 to 7: ICON, MET Norway, GFS and Météo-France in equal parts.
- Nights 4 and 5 are labelled "rough outlook"; 6 onward "little better than the usual odds".
- A missing model's weight is shared out if at least half the weight remains.
- "Go" is 60 or more. It is cloud only: no smoke, rain or wind.

## What is known

- **Holds:** less error than the old forecast (21.4 against 29.2 points out of 100, one day ahead, 330 nights of 2026). This also held across fitting years, at two places 70 to 80 km away and against other measures of the sky.
- **Does not reliably hold:** fewer wasted trips. It depends on the year, the place and how long you stay out.
- **Weak:** from about six days out the number is no closer than the usual for the month.
- **Unknown:** whether satellite "cloud" stops a camera, how good the afternoon forecast is, anything beyond 80 km, any year after 2026.
- 2026 has been looked at many times. Anything chosen by looking at it is a lead, not a result.

## Commands

From the repository root, on `feature/weather-score`:

```bash
uv run --group weather pytest -q                 # tests
uv run python -m weather.score                   # tonight and the next six nights
uv run python -m weather.benchmark               # rank, fit, test; rewrites blend.json and the tables
uv run python -m weather.checks                  # later tests; add "fetch" the first time
python3 -m weather.forecasts                     # past forecasts (slow)
uv run --group weather python -m weather.goes    # satellite record
uv run python -m weather.airports                # satellite against airport reports
uv run --group weather python -m weather.subs FOLDER
uv run --group weather --with matplotlib python -m weather.figures
```

**The site, on `main`:** check a build with `cd web && npx vite build --outDir SOME_TEMP_FOLDER --emptyOutDir`. Plain `npm run build` overwrites the committed `satfov/web_dist`. Pushing `main` deploys. The deploy first downloads from celestrak.org, which has timed out once; `gh run rerun RUN_ID --failed` fixed it.

## Running the 2027 test

The candidates and the decision rule are in [the 2027 rule](weather-forecast-2027-rule.md). There is no script for it yet. Before writing one:

- The night of 31 December 2027 runs into 1 January 2028, so both downloads must reach that day.
- `weather/forecasts.py` stops at 29 December 2026. Move `END`, then delete `weather/cache/forecasts/*.json.gz` (keep `parts/`): a model whose file exists is never downloaded again. `era5()` has its own end date.
- `weather/goes.py` stops at 30 December 2026. Move `END`. Months already in `weather/cache/goes/` are skipped, so delete any month saved part-way. Without that folder it reads the whole record again.
- After moving those dates, do not rerun `weather.benchmark` casually: it tests on everything from 2026 on and overwrites `blend.json` and the tables. The rule pins the current recipe to commit `a6d8322`.
- `weather/checks.py` is fixed to 2026.

## Traps

- Open-Meteo: one request at a time, a long timeout, no quick retries.
- The live forecast service returned no cloud values for the ECMWF ensemble mean on 31 December. Averaging its 51 members from the ensemble service works; candidate C would need that to go live.
- GitHub can switch off scheduled workflows after 60 days without repository activity. After a long gap, check `gh workflow list --all`. This also affects the site's three-hourly rebuild.
- The Astrospheric API and Clear Sky Chart are not available to this project.
- Copilot and other sessions work in the same folder and push to the same repository. The checked-out branch can change under you, and switching it can upset their test runs. Use `git worktree add --detach` and `git push origin HEAD:BRANCH`, and fetch before pushing.
- A fresh worktree lacks the files git ignores. For a test build of the site, copy `cameras.json`, `targets.json` and `catalog.json` from `web/public/` or the page comes up empty, and link `web/node_modules`.

## How the user likes to work

- Commit and push every change without asking. No `Co-Authored-By` lines.
- Score work goes on the feature branch. Merge only when asked.
- The report says "AI agents from two vendors" checked it. Copilot's was the only review independent of the author. If Copilot was running a Claude model, that wording overstates it.

## Ideas not built

Longest clear spell, a smoke and haze factor, a rain and wind gate, a warning when models disagree, treating high and low cloud differently, adding the ECMWF ensemble mean or AIFS, seeing and transparency.
