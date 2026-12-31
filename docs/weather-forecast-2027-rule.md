# The 2027 test of the sky score

Fixed on 31 December 2026, before the first 2027 night. Nothing here is to be changed from 1 January 2027. If the test has to depart from it, the write-up says how and why.

## Question

Should the sky score's recipe for tonight and tomorrow be replaced?

## Candidates

Nothing is refitted.

| | Recipe |
| --- | --- |
| A | The current one: `near` in `weather/data/blend.json` as at commit `a6d8322`, weights and curve |
| B | ICON, HRRR, Météo-France, HRDPS and GFS, 20% each, no curve |
| C | B's five and the ECMWF ensemble mean, one sixth each, no curve |

Open-Meteo's names for B and C: `icon_seamless`, `ncep_hrrr_conus`, `meteofrance_seamless`, `gem_hrdps_continental`, `gfs_global`, `ecmwf_ifs025_ensemble_mean`.

C was suggested by a check made after 2026 had been seen. 2027 is its first fair test.

## Data

- **Nights:** 1 January to 31 December 2027. A night runs noon to noon, Toronto time, and is dated by its evening.
- **Place:** Barrie town centre, 44.39 N, 79.69 W.
- **Forecasts:** Open-Meteo Previous Runs, `cloud_cover_previous_day1`.
- **Truth:** GOES-East Clear Sky Mask, the 7 by 7 pixel box of `weather/goes.py`, at hours with the Sun at −15° or lower and at least 25 good pixels.
- **A night's clear share** is 1 minus the mean cloud over those hours.

## Missing data

- In any recipe, if the models present hold at least half its weight, their weights are shared among them; otherwise that hour has no forecast (`as_live` in `weather/checks.py`).
- A recipe scores a night only if it has a forecast for every hour the satellite has.
- For C, the ensemble mean must also be present at every one of those hours.

## Decision

- B and C are each compared with A on the nights both can score, by the mean squared error of the night's clear share.
- A candidate passes if the 90% range of its difference from A lies wholly below zero, resampling in blocks of 7 nights with 2,000 draws (`interval` in `weather/benchmark.py`).
- C can pass only if it can score at least 80% of the nights that A can score.
- If one candidate passes, it replaces A. If both pass, the one with the lower error on the nights both can score replaces A. If neither passes, A stays.
- False go and good nights caught at 60 are reported for all three, with their counts. They play no part in the decision.
