# Does a plain ECMWF + GEM average beat the planner's forecast at Barrie?

31 December 2026. A fixed, unfitted test: nothing here was tuned. For the fitted
and calibrated blend, see [the weather results](../../docs/weather-forecast-results.md).

The planner takes Open-Meteo's "best match", which at Barrie was identical to
NOAA's GFS series (HRRR for the first two days) on every archived hour.

## Findings

- **ECMWF + GEM average, nights 1-3: do not adopt.** It catches more clear
  nights but says go far too often.
- **ECMWF single run, nights 4-7: no clear gain.**
- **ECMWF ensemble mean, nights 4-7: better**, on a short archive.

"Right" is how often the go or no-go call matched the sky, with go meaning at
least 60% of the dark hours clear. Truth is the GOES satellite cloud mask over
Barrie.

| Nights | Period (nights scored) | Forecast | Right | Clear nights caught | "Go" calls that were cloudy |
| --- | --- | --- | --- | --- | --- |
| 1-3 | Feb 2024 to Dec 2026 (1,040) | Current | 83% | 61% | 23% |
| | | ECMWF + GEM | 80% | 88% | 39% |
| 4-7 | Feb 2024 to Dec 2026 (1,042) | Current | 74% | 45% | 41% |
| | | ECMWF | 72% | 68% | 47% |
| | | ECMWF + GEM | 73% | 72% | 47% |
| 4-7 | Feb to Dec 2026 (297) | Current | 70% | 41% | 44% |
| | | ECMWF | 73% | 58% | 41% |
| | | ECMWF ensemble mean | 77% | 49% | 26% |

Why the average loses: it leans clear (GEM by about 20 points, ECMWF by up to 17
in 2024). It does order nights somewhat better (a clear night ranked above a
cloudy one 90% of the time against 87%). With its go line moved so that it says
go as often as the current forecast, it is right 84% of the time against 83%, a
difference within chance. In 2026 alone the two were about even.

## Cautions

- **Airport reports point the other way** for the average: it beats the current
  forecast against Pearson and Muskoka. They report 37-38% of nights clear,
  against 30% from the satellite at Barrie, which favours a forecast that leans
  clear. About half of that gap is place (the stations are 70-80 km away) and
  half is the stations reading clearer than the satellite at their own sites.
  Night by night, satellite and station still agree on 87-90% there. ERA5 at
  Barrie agrees with the satellite.
- The satellite may count thin cloud that hardly affects imaging. If it does,
  the average is better than it looks here.
- The ensemble mean is archived only from February 2026, with no January.
- "Night 3" is the forecast issued 3 x 24 hours ahead. A forecast from the same
  afternoon may do somewhat better.
- For live use, the forecast API returned no values for the ensemble mean's
  cloud cover (31 December 2026). Averaging the 51 runs from the ensemble API
  works.

## Running it

Needs the files from `python3 -m weather.forecasts` and `weather.goes`.

```bash
args=(weather/cache/forecasts weather/cache/metar weather/data/goes_cloud.csv.gz)
python3 analysis/cloud_blend/backtest.py $args   # every night 1-7; writes nightly.csv
python3 analysis/cloud_blend/summary.py $args    # the comparisons above
```

With bash, write `"${args[@]}"` in place of `$args`.

Data: NOAA GOES-16 and GOES-19; Open-Meteo (CC BY 4.0) and the weather services
whose models it serves; airport reports from the Iowa Environmental Mesonet.
