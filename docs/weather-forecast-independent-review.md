# Independent review of the weather forecast report

**Date:** 31 December 2026

**Reviewer:** Copilot SDK AI assistant

**Scope:** Review of the weather forecast report and the implementation on the
`feature/weather-score` branch. This is an independent verification, not a
peer review or a claim that the result will generalize.

## Executive finding

The implementation supports the report's **narrow core claim**:

> On the 2026 Barrie holdout, a weighted and calibrated blend of free weather
> models outperformed the site's previous HRRR/GFS `best_match` method.

The generated benchmark tables and blend recipe were reproducible. The weather
tests pass. The report also does a better-than-average job of stating limitations,
especially about thin cloud, one-place/one-year validation, and post-test analysis.

However, the report should not yet be treated as proof that the blend is a
universally better astrophotography forecast.

## What was checked

1. Located the implementation on `feature/weather-score`.
2. Created an isolated detached worktree at that branch.
3. Copied the cached forecast data into the worktree.
4. Ran:

   ```bash
   uv run pytest -q tests/test_weather_score.py tests/test_weather_log.py
   uv run python -m weather.benchmark
   uv run python analysis/cloud_blend/backtest.py \
     weather/cache/forecasts weather/cache weather/data/goes_cloud.csv.gz
   ```

5. Compared the generated benchmark tables and blend recipe with the report.

## Results of the check

### Reproducibility

- **16 weather tests passed.**
- `weather.benchmark` generated the 1-day and 3-day tables and
  `weather/data/blend.json`.
- The generated tables reproduced the report's main holdout figures.
- The second-analysis scripts also ran with the repository data.

### Reproduced headline result

At 1 day ahead on 330 usable 2026 nights:

| Method | RMSE points | False go at 60 | Good nights caught |
| --- | ---: | ---: | ---: |
| Fitted blend | 21.4 | 13% | 72% |
| Previous site method | 29.2 | 19% | 57% |

At 3 days ahead on 356 nights:

| Method | RMSE points |
| --- | ---: |
| Blend | 25.0 |
| Previous site method | 31.8 |

The exact generated table should remain the source of truth if rounded
numbers differ elsewhere.

### Controls

The current method calibrated in the same way reached 26.9 RMSE at 1 day,
rather than 21.4. Mixing the current method with a monthly climate average
reached 27.5. This makes the gain appear to be more than calibration or simple
hedging.

## What this establishes

The evidence supports these conclusions:

1. The implementation and generated tables are internally reproducible.
2. The 2026 holdout was not used to fit the reported blend.
3. The blend beats the previous method on the 2026 satellite truth for 1-day
   and 3-day RMSE.
4. At the fixed 60-point line, the blend also has fewer false go calls and
   catches more good nights in the 1-day holdout.
5. The report does not claim that the blend's 4–7-day performance is tested.

## Important weaknesses for Claude to address

### 1. Satellite truth may not match astrophotography

The GOES clear-sky mask can count thin cloud. If thin cloud is usable for the
camera, a forecast that predicts fewer cloudy hours could be unfairly penalized.

The sub-exposure check is much stronger for recognizing clear frames than for
recognizing cloudy frames:

- When the satellite said clear, stars were gone in only 1 of 131 frames.
- When it said cloudy, stars were never gone, and half the counts were near
  normal.

These data support the "clear" classification but do not prove the "cloudy"
classification. The report should preserve this uncertainty prominently.

**Recommended follow-up:** Collect an all-sky or local cloud-sensor truth record,
and evaluate both satellite-cloud categories and actual imaging usability.

### 2. One place and one test year

The fitted weights are tuned for Barrie and tested on 2026 alone. Barrie,
Pearson, Muskoka, lake-effect weather, and satellite view geometry are not
interchangeable.

**Recommended follow-up:** Obtain at least another independent test year and
test at more than one location before adding territorial scope beyond Barrie.

### 3. Airport and satellite truth rank forecasts differently

The report shows that the fixed ECMWF + GEM average:

- loses to the current method under satellite or ERA5 truth;
- appears to win under Pearson or Muskoka airport reports.

The airport-versus-satellite gap is both a place difference and a measurement
method difference.

**Recommended follow-up:** Report place and measurement-method sensitivity
before adopting a fixed average or changing a go/no-go policy.

### 4. Some ECMWF findings were post-test

AIFS and the ECMWF ensemble mean were analyzed after the main 2026 holdout and
should be treated as candidates. The report does not claim to have validated a
blend containing them.

**Recommended follow-up:** Run a fresh, prespecified fit and holdout that
includes these sources. Do not report selection from the test year as
independent evidence.

### 5. The go-line result has a trade-off

The blend catches more good nights, but the matching line changes false-go and
caught-night trade-offs. At the 69 matched line, the blend is more cautious:

- 5% false go;
- 56% good nights caught;

versus the site at 60:

- 19% false go;
- 57% good nights caught.

This is a valid policy choice, but it is not automatically the same as
"better" for every observer.

**Recommended follow-up:** Clearly present both the fixed 60-line result and the
user-configurable trade-off. Avoid treating one threshold as the only right
choice.

### 6. Winter performance remains poor

The report finds that good winter nights are rare and the blend missed roughly
three quarters of them. A low false-go rate in winter can partly reflect calling
"go" very seldom.

**Recommended follow-up:** Preserve winter as a separately reported stratum and
collect enough good winter nights before a launch claim.

### 7. Data recency and forecast lead-time details

The holdout used forecasts issued 24 hours before each hour, not necessarily
the forecast available at the user's afternoon planning time.

**Recommended follow-up:** Continue the live forecast logger and measure
same-afternoon performance separately. That result should not be inferred from
the 1-day-ago archive.

### 8. Random block uncertainty

The bootstrap resamples seven-night blocks and the second analysis resamples
calendar-week blocks. That is appropriate for persistent weather spells, but
block bootstrap uncertainty still depends on the blocks and can be understated
if events persist for longer periods.

**Recommended follow-up:** Consider sensitivity to block sizes of 1, 7, 14, and
30 nights, plus a report of effective independent sample size.

## Methodological issues I would change or clarify

1. Add a prespecified validation protocol before the next fit.
2. Reserve a final test year that is unavailable during model and threshold
   selection.
3. Distinguish:
   - RMSE;
   - correct go/no-go calls;
   - false go;
   - caught good nights;
   - calibration reliability;
   - ranking or discrimination.
4. Do not combine model selection, threshold selection, and holdout evaluation
   in the same year.
5. Report 95% or 90% ranges only alongside their resampling method.
6. Include number of good nights and no-go nights in every winter or seasonal
   table.
7. Add live same-afternoon measurements after several weeks.
8. State whether performance is against mean satellite cloud or actual camera
   usability.

## Suggested text to use in the report

The report could state:

> In one 2026 Barrie holdout against the GOES-East cloud mask, the blend
> improved RMSE and the go/no-go trade-off relative to the previous method.
> It was not designed or tested for use at any other place or against a local
> camera truth record. These findings justify continued validation, not a
> claim of globally superior performance.

## Bottom line for Claude

The evidence is sufficient to support **limited adoption for Barrie as an
experiment**, with live monitoring and clear reporting of uncertainty.

It is not sufficient to support any of the following:

- proof of permanent superiority;
- proof at locations outside the tested area;
- proof that the current weights remain optimal;
- use of the 4–7-day blend as tested;
- use of AIFS or ensemble mean as a validated blend member;
- adoption of a fixed ECMWF + GEM average;
- an interpretation of a score of 70 as exactly 70% of every camera's usable
  clear sky.

## Files and sources reviewed

- `docs/weather-forecast-report.md`
- `docs/weather-forecast-tables.md`
- `weather/benchmark.py`
- `weather/blend.py`
- `weather/goes.py`
- `weather/airports.py`
- `weather/score.py`
- `weather/data/blend.json`
- `analysis/cloud_blend/backtest.py`
- `analysis/cloud_blend/README.md`
- `tests/test_weather_score.py`
- `tests/test_weather_log.py`
