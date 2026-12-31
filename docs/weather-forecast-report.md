# Forecasting clear skies for astrophotography at Barrie, Ontario

**A test of free weather models against satellite measurements, 2024 to 2026**

31 December 2026. Barrie Astronomy club astrophotography tools.

**Who did the work:** Claude, an AI model made by Anthropic, carried out the analysis and wrote this report.

**Checked by AI agents from two vendors:** GitHub Copilot, working independently of the author, [reviewed the work](weather-forecast-independent-review.md). It reran the weather tests, the benchmark and the second analysis's backtest on the same downloaded data, found the main result supported (the blend beat the old method at Barrie in 2026) and the score fit for use there as an experiment, and listed weaknesses. Claude [tested those and replied](../helpmegetbetter.md), then corrected this report. Copilot looked again at section 4.10 and the labels on the live site, found the section consistent with the saved results, and asked for two changes to it, which are made. The other corrections have not been reviewed again. Section 5 is an earlier check by a second Claude session. This is not a peer-reviewed paper.

**Since it was written:** the score went on the site's target pages later the same day. Where this report says "the site today" or "the current method", it means the single-model forecast those pages used before that. After the review, later on 31 December, we added section 4.10 and the 4 to 7 day results in 4.8, and corrected the abstract and sections 4, 6 and 7. See [Conclusions](#7-conclusions-and-next-steps).

## Abstract

The site's planner shows one forecast model's cloud cover and calls a night worth going out if at least 60% of its dark hours are clear. We built an hourly record of what the sky over Barrie actually did from the GOES-East satellite (9,516 dark hours, 1,090 nights), compared free forecasts against it, and fitted a combination of models on 2024 and 2025. On 330 nights of 2026 that the fitting never saw, using forecasts made one day ahead, the combination's error in the share of a night that was clear was 21.4 points out of 100, against 29.2 for the current method. Of the nights it called "go", 13% were not (current: 19%), and it caught 72% of the good nights (current: 57%). Calibrating or hedging the current forecast on its own did not produce this gain. Later checks found the smaller error again when fitting on one earlier year and testing on the other, at two places 70 to 80 km away, and against other measures of the sky. The drop in wasted trips was less dependable: it reversed in one of the year tests, was absent when the recipe was applied at Toronto Pearson and nearly absent for the first three hours of a night. All figures judge against satellite cloud, not against what a camera can use. Three days ahead, the combination still did better than the current method (error 25.0 against 31.8); nights 4 to 7 were tested later, and by 6 to 7 days the score is no closer to the truth than the usual for the month. A second analysis, by a separate session, showed that a plain two-model average should not be adopted, that the ECMWF ensemble mean is a strong candidate we have not yet included, and that airport reports can rank forecasts differently from the satellite. The results rest mainly on one place, one test year and a satellite that may count cloud too thin to matter to a camera.

**Contents:** [1. Question](#1-question) · [2. Data](#2-data) · [3. Methods](#3-methods) · [4. Results](#4-results) · [5. The second analysis](#5-the-second-sessions-analysis) · [6. Discussion](#6-discussion-and-limitations) · [7. Conclusions](#7-conclusions-and-next-steps) · [Reproducing this](#reproducing-this)

## Terms used

| Term | Meaning |
| --- | --- |
| Dark hour | A whole hour with the Sun 15 degrees or more below the horizon, as in the planner |
| Night | The dark hours from one noon to the next, dated by the evening, Toronto time |
| Clear share | 1 minus the average cloud over the night's dark hours |
| Good night, "go" | Clear share of 60% or more: a **good** night measured so; a **go** forecast so |
| False go | Of the nights called go, the share that were not good |
| Caught | Of the good nights, the share that were called go |
| Error | Root-mean-square difference between forecast and measured clear share, in points out of 100 |
| Lean | Mean of forecast minus measured; above zero means too hopeful |
| 1 day ahead | For each hour, the forecast that was issued 24 hours before it |

## 1. Question

The planner takes Open-Meteo's "best match" total cloud, averages it over the dark hours and applies the 60% line. At Barrie, "best match" is NOAA's US series: the HRRR model for the first two days, then GFS. The two archives match hour for hour, apart from 32 hours in April 2026 at two lead times.

We asked:

1. What did the sky at Barrie actually do, and can that measurement be trusted?
2. How good is each free forecast on its own?
3. Can a combination of them beat the current method on data it was not fitted to?
4. Can the result be given as one score from 0 (do not go) to 100 (no cloud all night)?

The score is **100 × (1 − expected cloud)**, averaged over the night's dark hours. It is an expected share of clear sky. A score of 50 can mean a half-clear night or an even chance of a clear or a cloudy one.

The [plan](weather-forecast-plan.md) also proposes a smoke and haze factor and a rain and wind safety gate. **Neither is built.** The score tested here is cloud only.

## 2. Data

### 2.1 Measured cloud: GOES-East

The truth record comes from the Clear Sky Mask (product ABI-L2-ACMC) of NOAA's GOES-16 satellite, and of GOES-19 from 7 April 2025, when it took over the GOES-East position. The files are public on Amazon Web Services.

- **Times:** the first scan of each UTC hour with the Sun at −12 degrees or lower, from January 2024 to 30 December 2026. The tests use only the hours at −15 or lower.
- **Places:** Barrie town centre (44.39 N, 79.69 W), Toronto Pearson airport and Muskoka airport. The airports are there to check the satellite.
- **Parallax:** the satellite views Ontario at a slant, so each place is read where a cloud 4 km above it would appear.
- **Value:** the share of good-quality pixels flagged cloudy in a box of 7 by 7 pixels, about 14 by 21 km. Boxes of 3 and 15 pixels are also stored. An hour is used if at least 25 of the 49 pixels are good.
- **Efficiency:** only the needed parts of each file are downloaded, about 0.4 MB of 4.3 MB.

The Barrie record holds 9,516 dark hours on 1,090 nights: 28% of hours clear (cloud 25% or less), 63% cloudy (75% or more) and the rest partly cloudy.

### 2.2 Forecasts

Past forecasts come from Open-Meteo's Previous Runs service, which returns what each model said a set number of days before each hour. We fetched total cloud at Barrie from 1 January 2024 to 29 December 2026: 17 series, up to 7 days ahead for five of them and 3 days for the rest.

![Months with usable 1-day forecasts, by source](figures/weather/fig1-coverage.png)

*Figure 1. Months in which each source covers more than half the hours. 2024 and 2025 were used to fit and to choose; 2026 was held back for the test.*

Archives differ. A source entered the ranking only if it covered at least 90% of nights in both periods. NOAA's National Blend (76% of dark hours), UK Met Office (69%), ECMWF's AI model AIFS (61%) and the ECMWF ensemble mean (27%) did not, so they are scored separately and were not offered to the fit.

Weather services also revise their models. Each archive records the model as it was at the time, which is what a forecast user would have had.

### 2.3 Airport reports

Hourly sky reports from Toronto Pearson (CYYZ, with a human observer) and Muskoka (CYQA, automatic), from the Iowa Environmental Mesonet. Report codes were read as the most cloud each can mean: clear 0, FEW 25%, SCT 50%, BKN 87.5%, OVC 100%, taking the largest of the layers reported. The report nearest each hour was used, within 30 minutes.

### 2.4 Sub-exposures

Individual frames from past imaging sessions, which record where and when they were taken. One frame per camera, target, filter and exposure was sampled every 20 minutes, giving 333 frames. Only totals are published, not the frames or their locations.

### 2.5 The forecast logger

Some forecasts cannot be requested after the fact. A scheduled job, [weather-log.yml](https://github.com/stephentate0001/satfov/blob/main/.github/workflows/weather-log.yml) (on the main branch), records each afternoon what 24 sources say: 14 models, 5 ensembles, air quality, three Environment Canada map layers (seeing, sky transparency, smoke particles) and 7Timer. It saves to the `weather-log` branch. The logger started on 30 December 2026, so **no test here uses its data**; only the one-night example in section 6 does.

## 3. Methods

The work was done in this order:

1. Started the daily forecast logger, since its data cannot be recovered later (`weather/log_forecasts.py`).
2. Built the satellite record (`weather/goes.py`).
3. Checked the satellite against airport reports and sub-exposures (`weather/airports.py`, `weather/subs.py`).
4. Downloaded past forecasts (`weather/forecasts.py`).
5. Ranked each source, then fitted and chose a blend, using 2024 and 2025 only (`weather/benchmark.py`).
6. Judged the chosen blend on 2026, against the site's method and controls (same script).
7. Separately, a second session tested a fixed two-model average (section 5).

### 3.1 Scoring a night

For every source, hourly cloud was turned into a night's clear share in the same way as the measurement. A night counts for a source only if it has a value for **every** dark hour that the satellite has.

![One night scored hour by hour](figures/weather/fig8-example.png)

*Figure 2. A worked example, 5 September 2026: cloud in each of 8 dark hours as measured and as forecast a day ahead. Each legend entry gives the night's clear share. The night was good as measured (66% clear), and both the blend (73%) and the site (67%) called it go, though neither got the hour-to-hour pattern. The night was picked by rule (the first from September 2026 that was 30 to 70% clear with no missing hour), not for how well anything did.*

### 3.2 Fit, choose, test

| Step | Nights used |
| --- | --- |
| Fit weights and calibration curves | 2024 and 2025 (729 nights in the record) |
| Choose between kinds of blend | 2024 and 2025, each quarter year held out in turn and predicted from the others |
| Test | 2026 (361 nights in the record, 330 usable at 1 day ahead) |

Forecasts 1 day and 3 days ahead were fitted and tested separately. The 1-day recipe is used for nights 1 and 2, the 3-day recipe for nights 3 to 7.

### 3.3 Three kinds of blend

The pool offered to the blend was every source with full coverage, less the three "joined" series (best match, Canada joined, US joined), which only repeat their parts.

1. **Plain average:** start with no models, add whichever improves the average most, stop when none helps.
2. **Weighted:** weights by least squares on hourly cloud, none negative, summing to 1. Weights of 0.5% or less were dropped.
3. **Weighted and calibrated:** the weighted figure passed through a rising curve (isotonic regression) that maps "what the blend said" to "what was then seen".

### 3.4 Comparisons and controls

A forecast that avoids extremes scores a lower error whether or not it knows anything more. To separate real skill from this hedging, the blend was compared with:

- the **site today** (best match);
- the **site today, calibrated** by the same method as the blend;
- the **site today mixed with the usual for the month**, in the proportion that did best on 2024 and 2025 (77% to 23% at 1 day);
- the **usual for the month** alone, and **same as last night**.

### 3.5 Go lines

The site's line is 60. A forecast that leans cloudy or clear can trade false "go" for missed nights just by moving this line, so each forecast was also given a **matched line**: the highest that still caught as many good nights in 2024 and 2025 as the site does at 60.

### 3.6 Uncertainty

Cloudy spells last days, so neighbouring nights are not independent. Ranges on differences come from resampling the test nights in blocks of 7 (2,000 draws) and are 90% ranges.

### 3.7 Checks on the code

Automated tests cover the parts where a silent mistake would matter: the satellite view angles (against the worked example in NOAA's user guide), the direction of the parallax shift, bad-pixel handling, dark hours, weight fitting (recovers a known mix), the calibration curve (never falls), the score when a model is missing, the go-line measures, report codes, star counting and the logger. The project's full test suite passed (122 tests). A test run does not show that the archives or the satellite are right; section 4.1 is the check on the latter.

## 4. Results

### 4.1 Can the satellite be trusted?

**Against airport reports,** reading the satellite at each airport's own position, hours with the Sun at −12 degrees or lower. For both, "clear" means cloud of 25% or less and "cloudy" 75% or more:

| | Toronto Pearson | Muskoka |
| --- | --- | --- |
| Hours compared | 10,252 | 10,103 |
| Agreement when both say clear or cloudy | 94% | 91% |
| Same class of three (clear, partly, cloudy) | 82% | 81% |
| Of hours the station called cloudy, satellite called clear | 3% | 4% |
| Of hours the station called clear, satellite called cloudy | 9% | 15% |

A higher last figure at Muskoka is expected: its automatic sensor does not report very high cloud. Box size barely matters (clear-or-cloudy agreement 93 to 96% at Pearson, 89 to 92% at Muskoka).

The satellite's cloudy winters are borne out. From November to February, in dark hours, Pearson reported clear 22% of the time and the satellite 21%; Muskoka 20% and 18%. From March to October: Pearson 45% and 44%, Muskoka 49% and 41%.

**Against sub-exposures.** Stars in the middle of each frame were counted and compared with the best frames of the same setup (its 90th percentile): "clear" at 70% or more of that count, "gone" at 25% or less, "partly" between. Setups with fewer than 6 frames or too few stars were dropped, leaving 185 of the 333 frames, from 17 nights. The satellite was read at each frame's own position, from the scan nearest in time (within 15 minutes).

| Stars say | Satellite: clear | partly | cloudy |
| --- | --- | --- | --- |
| Clear | 109 | 28 | 10 |
| Partly | 21 | 6 | 10 |
| Gone | 1 | 0 | 0 |

When the satellite said clear, stars had gone in 1 of 131 frames. When it said cloudy (20 frames), stars were never gone, and in half the counts were near normal. Those 20 frames come from only 5 nights, so they are weak evidence. This check therefore supports the satellite's "clear" but **not** its "cloudy". Either it counts thin cloud that a camera can see through, or frames were taken in gaps. The check is also weak in itself: people do not image under solid cloud, and a setup that only ever saw cloud would be dropped for having too few stars.

### 4.2 The sky at Barrie

![Share of dark hours clear, by month](figures/weather/fig2-months.png)

*Figure 3. Measured share of dark hours clear, by month, 2024 to 2026.*

November to January are far the cloudiest months. Over the whole record 29% of nights were good. That sets the bar a forecast must clear: saying "do not go" every night would be right about seven nights in ten.

### 4.3 Each model on its own

![Error and lean of each model](figures/weather/fig3-models.png)

*Figure 4. Forecasts made 1 day ahead. The sources in each year are scored on identical nights (695 in 2024-25, 332 in 2026).*

| Source | Error 2024-25 | Lean | False go | Caught | Error 2026 | Lean | False go | Caught |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ICON (Germany) | 22.4 | −3 | 16% | 68% | 27.1 | −8 | 14% | 53% |
| Météo-France | 22.8 | 0 | 21% | 69% | 25.7 | −4 | 22% | 64% |
| GFS (US) | 23.5 | −3 | 21% | 72% | 26.6 | −7 | 15% | 64% |
| **Site today** (HRRR) | 23.7 | −5 | 16% | 67% | 29.3 | −9 | 19% | 57% |
| MET Norway | 28.9 | +14 | 41% | 89% | 24.5 | 0 | 27% | 75% |
| ECMWF IFS | 29.3 | +15 | 41% | 90% | 24.5 | −2 | 24% | 72% |
| JMA (Japan) | 32.4 | +13 | 42% | 78% | 31.5 | +13 | 37% | 79% |
| HRDPS (Canada, 2.5 km) | 34.7 | +21 | 48% | 96% | 33.5 | +20 | 42% | 92% |
| RDPS (Canada, 10 km) | 34.9 | +24 | 48% | 96% | 32.5 | +20 | 40% | 92% |
| GDPS (Canada, global) | 34.9 | +23 | 47% | 94% | 32.4 | +20 | 38% | 94% |

- The three Canadian models are much too hopeful: they expect about 20 points more clear sky than the satellite sees.
- The order changes between years. ECMWF's lean of +15 had gone in 2026; we do not know why. Weights need refitting from time to time.

Sources with gaps or a late start, each against the site today on the same nights (every night it covers):

| Source | Error | Site today | False go | Site today | Nights |
| --- | --- | --- | --- | --- | --- |
| ECMWF AIFS | 19.8 | 27.4 | 21% | 19% | 676 |
| ECMWF ensemble mean | 21.1 | 26.9 | 16% | 18% | 309 |
| UK Met Office | 24.0 | 25.5 | 15% | 14% | 712 |
| NOAA National Blend | 26.2 | 26.2 | 32% | 20% | 798 |

### 4.4 The blend

On held-out quarters before 2026, at 1 day, the three kinds were nearly tied: plain average 17.8, weighted 18.0, weighted and calibrated 17.8. The last was taken. At 3 days the plain average was best (24.6 against 24.8 for both others).

| Nights 1 and 2 (weighted, then calibrated) | Weight |
| --- | --- |
| Météo-France | 24% |
| ICON | 22% |
| HRRR | 21% |
| HRDPS | 13% |
| GFS | 12% |
| MET Norway | 6% |
| RDPS | 2% |
| JMA | 1% |

**Nights 3 to 7:** equal parts of ICON, Météo-France, GFS and MET Norway.

HRDPS earns a weight despite its lean, since calibration can remove a lean, and a model can add information that the others lack.

The choice of the calibrated kind was a tie (17.754 against 17.781 on the held-out quarters), and on 2026 the plain average did slightly better (error 20.9 against 21.4). We keep the chosen one until a new year can decide.

### 4.5 The test on 2026

Forecasts made 1 day ahead, 330 nights:

| | Error | Lean | False go at 60 | Caught at 60 | Matched line | False go there | Caught there |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **The blend** | **21.4** | −5 | **13%** | **72%** | 69 | **5%** | 56% |
| Site today | 29.2 | −9 | 19% | 57% | 60 | 19% | 57% |
| Site today, calibrated | 26.9 | −4 | 15% | 50% | 52 | 16% | 58% |
| Site today + usual for month | 27.5 | −8 | 17% | 56% | 54 | 22% | 60% |
| Usual for the month | 33.7 | −2 | never says go | 0% | | | |
| Same as last night | 42.6 | 0 | 46% | 55% | | | |

Blend minus each comparison. Below zero favours the blend, and none of the ranges reaches zero:

| Blend against | Squared error, points² (90% range) | False go at matched lines, points (90% range) |
| --- | --- | --- |
| Site today | −396 (−552 to −261) | −14 (−21 to −7) |
| Site today, calibrated | −268 (−360 to −183) | −12 (−19 to −4) |
| Site today + usual for month | −297 (−434 to −181) | −17 (−25 to −10) |

![Trade-off between good nights caught and false go](figures/weather/fig4-tradeoff.png)

*Figure 5. Every possible go line, 2026. Lower and further right is better. The blend can be set to be bold or cautious; at every setting shown it is at least as good as the current forecast.*

### 4.6 Does a score of 70 mean 70% clear?

![Score given against share of sky that was clear](figures/weather/fig5-reliability.png)

*Figure 6. 2026 nights grouped by score. The number by each point is the count of nights.*

| Score | Blend: nights | Share clear | Site today: nights | Share clear |
| --- | --- | --- | --- | --- |
| 0 to 20 | 161 | 12% | 195 | 18% |
| 20 to 40 | 49 | 32% | 34 | 49% |
| 40 to 60 | 33 | 53% | 27 | 57% |
| 60 to 80 | 49 | 76% | 22 | 65% |
| 80 to 100 | 38 | 92% | 52 | 85% |

The blend's scores run a few points low (said 69, saw 76) but close to what was measured. The site's run too low at the bottom and too high at the top.

### 4.7 Three days ahead, and by season

At 3 days ahead on 356 nights of 2026: error 25.0 against 31.8, false go 16% against 21%, caught 57% against 50%.

| 2026, 1 day ahead | Blend: error, false go, caught | Site today: error, false go, caught |
| --- | --- | --- |
| November to February (117 nights) | 21.2, 20%, 25% | 29.6, 0%, 12% |
| March to October (213 nights) | 21.5, 12%, 80% | 29.0, 19%, 64% |

**Winter is still poorly forecast.** Good winter nights are rare, and the blend missed three in four of them. The site's 0% false go in winter comes from calling go very seldom.

The winter shares rest on very few calls: of the 117 nights 16 were good, the blend said go 5 times (4 right) and the old method twice (both right).

### 4.8 How far ahead is a forecast worth having?

![Error against days ahead](figures/weather/fig6-lead.png)

*Figure 7. Error at 1 to 7 days, on the same 275 nights of 2026. Added after the main test.*

| Days ahead | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Site today: error | 26.6 | 27.7 | 30.2 | 36.3 | 38.7 | 40.2 | 44.8 |
| Site today: go/no-go right | 83% | 82% | 80% | 75% | 71% | 66% | 64% |
| ECMWF ensemble mean: error | 21.5 | 22.7 | 24.1 | 25.6 | 27.3 | 30.4 | 30.8 |
| ECMWF ensemble mean: right | 89% | 84% | 83% | 81% | 78% | 75% | 73% |

At 3 days the blend and the ensemble mean are level. The usual for the month has an error of 33.9, and always saying no would be right 66% of the time. On these nights the current forecast is worse than that average from 4 days out. The ensemble mean stayed better than the average through 7 days. The blend was fitted only at 1 and 3 days (20.1 and 24.2 on these nights).

A later test ran the 3-day recipe at 4 to 7 days, on 359 nights of 2026:

| Days ahead | 4 | 5 | 6 | 7 |
| --- | --- | --- | --- | --- |
| Blend: error | 28.6 | 30.3 | 34.6 | 37.5 |
| Site today: error | 36.1 | 37.5 | 39.7 | 42.9 |
| Blend: false go | 20% | 31% | 34% | 43% |
| Site today: false go | 31% | 40% | 50% | 52% |
| Blend: go/no-go right | 80% | 75% | 74% | 71% |
| Site today: go/no-go right | 76% | 72% | 68% | 67% |

On these nights the usual for the month has an error of 34.2, and always saying no is right 68% of the time. The blend beat the old method throughout, but from 6 days its number is no closer to the truth than the month's usual figure.

### 4.9 Two checks made after the test

These were not planned in advance, so read them as leads rather than proof.

**The two ECMWF sources that were left out**, on the same 2026 nights, 1 day ahead:

| | Error | False go | Caught | Nights |
| --- | --- | --- | --- | --- |
| Blend / AIFS | 21.4 / 21.7 | 12% / 22% | 72% / 80% | 332 |
| Blend / ensemble mean | 20.0 / 21.3 | 13% / 16% | 81% / 83% | 281 |

Each alone comes close to the whole blend on error, though AIFS calls go wrongly more often. Both should be offered to the next fit.

**Judging the blend by the airports instead of the satellite** (forecasts are still for Barrie, 70 to 80 km from both stations):

| 2026, judged by | Blend: error, false go, caught | Site today: error, false go, caught |
| --- | --- | --- |
| Pearson | 21.1, 20%, 68% | 30.3, 25%, 54% |
| Muskoka | 29.4, 11%, 59% | 36.4, 11%, 52% |

The blend still has the smaller error and catches more good nights at both. Its false go is lower at Pearson and about the same at Muskoka. Reading "broken" cloud as 75% instead of 87.5% does not change this.

### 4.10 Checks made after the outside review

All were made after the test, on data already used or seen (the year tests use 2024 and 2025, the others 2026), so they can show that a claim is fragile but cannot confirm one. Each pair is blend / site today, 1 day ahead. False go is a share of the go calls, and caught a share of the good nights.

| Test | Error | False go | Caught | Go calls | Good nights, of all |
| --- | --- | --- | --- | --- | --- |
| Fit on 2024, test on 2025 | 17.6 / 24.1 | 11% / 19% | 72% / 63% | 80 / 77 | 98 of 362 |
| Fit on 2025, test on 2024 | 18.1 / 23.3 | 19% / 13% | 82% / 71% | 104 / 83 | 102 of 333 |
| The Barrie recipe at Toronto Pearson, 2026 | 21.2 / 30.2 | 16% / 15% | 70% / 53% | 103 / 78 | 125 of 360 |
| The Barrie recipe at Muskoka, 2026 | 22.5 / 30.8 | 8% / 9% | 59% / 56% | 79 / 77 | 124 of 360 |
| First three dark hours at Barrie, 2026 | 25.1 / 32.6 | 22% / 23% | 69% / 62% | 92 / 83 | 104 of 330 |

The year tests are not clean: the kind of blend and the models offered to it were chosen using both years. Judged by 3 or 15 pixel boxes, the satellite's cloud probability or the ERA5 reanalysis, the blend still had the smaller error, but its false go ran from 6% to 26%, so the level depends on what is counted as cloud. All results are in [the checks file](weather-forecast-checks.txt).

## 5. The second session's analysis

A second Claude session, working in the same repository, asked a narrower question with its own code (on the same downloaded forecasts and satellite record; the two sessions compared notes): **does a plain, unfitted average of ECMWF and Canada's GEM series beat the current forecast?** It is in [analysis/cloud_blend/](../analysis/cloud_blend/README.md). We reran its scripts: the nightly data file came out identical and its quoted figures reproduced.

### 5.1 How it differs from the work above

| | Sections 3 and 4 | Second analysis |
| --- | --- | --- |
| Forecast tested | fitted, calibrated blend | fixed ECMWF + GEM average; ECMWF alone; ensemble mean |
| Fitting | on 2024-25, tested on 2026 | none, so all years are a fair test |
| Truth | satellite | satellite, the ERA5 reanalysis, both airports |
| Lead times | 1 and 3 days | 1 to 7 days, grouped as nights 1-3 and 4-7 |
| Airport "broken" cloud | 87.5% | 75% |
| Uncertainty | 90% ranges, 7-night blocks | 95% ranges, calendar-week blocks |
| Extra measures | matched go line | ranking (chance a good night is forecast above a poor one); go line set to say go as often as the site |

### 5.2 Its results

Nights 1 to 3, judged by satellite, 1,040 nights:

| Forecast | Right | Caught | False go | Ranking |
| --- | --- | --- | --- | --- |
| Site today | 83% | 61% | 23% | 87 |
| ECMWF + GEM average | 80% | 88% | 39% | 90 |

- **Do not adopt the average.** It catches more good nights but says go far too often, because both its parts lean clear.
- It does order nights better. With its go line moved so that it says go as often as the current forecast, it is right 84% of the time against 83%, a difference within chance. In 2026 alone the two were about even.

Nights 4 to 7:

| Period | Forecast | Right | Caught | False go |
| --- | --- | --- | --- | --- |
| 2024-26, 1,042 nights | Site today | 74% | 45% | 41% |
| | ECMWF alone | 72% | 68% | 47% |
| | ECMWF + GEM | 73% | 72% | 47% |
| Feb to Dec 2026, 297 nights | Site today | 70% | 41% | 44% |
| | ECMWF alone | 73% | 58% | 41% |
| | **ECMWF ensemble mean** | **77%** | 49% | **26%** |

- ECMWF alone is no clear gain.
- **The ensemble mean is clearly better** (right 7.6 points more often, 95% range 4.8 to 10.6), on a short archive with no January.
- A practical catch: on 31 December 2026 the live forecast service returned no cloud values for the ensemble mean. Averaging its 51 members from the ensemble service works.

### 5.3 Airport reports point the other way

![The fixed average judged four ways](figures/weather/fig7-judges.png)

*Figure 8. The second analysis's average against the current forecast, nights 1 to 3, judged by four measures of the sky.*

Judged by the satellite or ERA5, the current forecast makes more right calls. Judged by either airport, the average does. The airports report more good nights (37 to 38%) than the satellite sees at Barrie (30%), which rewards a forecast that leans clear.

Two things make up that gap:

- **Place.** By satellite alone, 29% of nights were good at Barrie and 34% at Pearson, and the two places differed on 12% of nights.
- **Method.** At the airports' own positions, stations still report somewhat more good nights than the satellite (Pearson 37% against 34%, Muskoka 38% against 32%), though they agree night by night 87 to 90% of the time.

This is the most important open doubt. It does not reverse the result for the fitted blend (section 4.9), but that blend was calibrated to the satellite. If the satellite reads too cloudy, so does the score.

### 5.4 What the two analyses say together

- **Which models are averaged matters.** A fixed ECMWF + GEM average leans clear and should not be adopted. In section 4.4, a plain average of models picked on 2024-25 did as well on held-out quarters as the weighted and calibrated one. So the gain comes mainly from choosing the right models, not from fine-tuning their weights.
- **Agreed:** the ECMWF ensemble mean is promising, above all beyond 3 days.
- **Learned from the second:** hedging can pass for skill, which led to the controls in section 3.4; and the choice of truth can change a ranking.
- **Not tested by the second:** the fitted blend itself.

## 6. Discussion and limitations

**What the gain is.** On a year not used for fitting, the blend cut the error by about a quarter and caught more good nights with fewer wasted trips. The controls show this is not just caution or recalibration.

**What limits it:**

1. **Thin cloud.** The satellite may count cloud that hardly affects imaging, and section 4.1 gives some evidence that it does. Models that ignore thin high cloud would then be better than they look here.
2. **One test year, one place.** The weights are fitted for Barrie and judged on 2026. The smaller error also held at two places 70 to 80 km away (section 4.10). Further out they are unchecked, although the site applies them out to 200 km.
3. **Lead time.** "1 day ahead" means issued 24 hours before each hour. The afternoon forecast you act on is newer, and we have not measured it. Do not assume it is better: in Open-Meteo's archive of each run's first few hours, HRRR and HRDPS, a third of the weight for tonight and tomorrow, were less accurate than their day-ahead forecasts.
4. **Winter** nights remain hard (section 4.7).
5. **Total cloud only.** Low, middle and high cloud are not treated differently. Smoke, haze, seeing, dew, rain and wind are not in the score.
6. **Choices made with the test year in view.** Which sources had enough coverage to enter the fit depended on coverage in both periods, including 2026 (not on how well they scored). The site's line of 60 was kept as the official go line after seeing results; the line set in advance from 2024-25 (69) is reported beside it. Sections 4.8 to 4.10 were added afterwards.
7. **An early look.** A trial run of the benchmark on 8 of the models was made while the download was unfinished; only its 2024-25 section was read.
8. **Sample size.** About a thousand nights, with neighbouring nights alike. Small differences between blends cannot be told apart.
9. **Gaps in models.** The benchmark skipped any night on which any model in the blend was missing, which left out 28 nights of 2026. Scored as the live site does it (358 nights), error is 21.3, false go 12% and good nights caught 71%.

**A single night.** For 30 December 2026 the logged evening forecasts said 79% clear (HRDPS), 30% (site's method) and a score of 18 (blend). The sky turned out 6% clear. One night proves nothing; it is here to show what the numbers look like.

## 7. Conclusions and next steps

1. The satellite record is a usable free truth for Barrie, with a doubt about thin cloud.
2. No single model is best, and the site's current one is beaten by several.
3. A blend of models clearly beats the current method at 1 day (weighted and calibrated) and at 3 days (a plain average). The smaller error is the dependable part. Whether it also saves wasted trips depends on the year, the place and how long you stay out (section 4.10).
4. Its 0 to 100 score means roughly what it says.
5. Do not use a plain ECMWF + GEM average.

Next, in order:

1. Test the current recipe on 2027 against two alternatives, one with the ECMWF ensemble mean, under a rule [fixed on 31 December 2026](weather-forecast-2027-rule.md).
2. **Done, 31 December:** the score is on the Imaging Targets and Visual Targets pages of the live site (main branch), used within 200 km of Barrie for the next 7 nights, with the 6th and 7th marked as little better than the usual odds. The longest clear spell is not shown, since it has not been tested. The site holds a copy of `weather/data/blend.json` as `web/src/blend.json`, so a refit must be copied there.
3. Test whether high cloud matters less than low (experiment 5 of the plan).
4. Test whether disagreement between models warns of a bad forecast (experiment 6).
5. After some weeks of logging, measure how good the same-afternoon forecast is.
6. Then smoke, transparency and seeing.

## Reproducing this

Code is on the `feature/weather-score` branch. Run from the repository root.

| Command | What it does |
| --- | --- |
| `uv run --group weather python -m weather.goes` | build or extend the satellite record |
| `python3 -m weather.forecasts` | download past forecasts (slow; also runs on GitHub via `weather-fetch.yml`) |
| `uv run python -m weather.airports` | satellite against airport reports (4.1) |
| `uv run --group weather python -m weather.subs FOLDER` | satellite against sub-exposures (4.1) |
| `uv run python -m weather.benchmark` | ranking, blend fit and 2026 test; writes [the tables](weather-forecast-tables.md) and `weather/data/blend.json` |
| `uv run --group weather --with matplotlib python -m weather.figures` | figures and the other numbers in this report |
| `uv run python -m weather.score` | score for tonight and the next six nights |
| `uv run python -m weather.checks` | the later tests in 4.8, 4.10 and 6; `fetch` first downloads what they need |
| `uv run --group weather pytest -q` | tests |

The second analysis has its own commands in [its README](../analysis/cloud_blend/README.md).

In the repository: the satellite record (`weather/data/goes_cloud.csv.gz`), the recipe (`weather/data/blend.json`) and the second analysis's nightly values. Not in it: downloaded forecasts and airport reports (refetchable) and anything about individual sub-exposures. Archives are sometimes revised, so a fresh download may not reproduce every last digit.

## Data sources and references

- NOAA GOES-16 and GOES-19, [Clear Sky Mask](https://www.star.nesdis.noaa.gov/goesr/product_cp_clearskymask.php), and [notes on its limits](https://vlab.noaa.gov/web/towr-s/goes-csm)
- [Open-Meteo](https://open-meteo.com/) (CC BY 4.0; [terms](https://open-meteo.com/en/terms)) and the weather services whose models it serves: Environment and Climate Change Canada, NOAA, ECMWF, DWD, Météo-France, MET Norway, JMA, UK Met Office
- Airport reports from the [Iowa Environmental Mesonet](https://mesonet.agron.iastate.edu/request/download.phtml)
- ERA5 reanalysis (ECMWF / Copernicus), through Open-Meteo
