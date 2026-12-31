# Weather forecast: plan of experiments

Written 30 December 2026. The logger and experiments 1 to 4 are done: see [the results](weather-forecast-results.md).

## In short

- The site shows one forecast model's total cloud. For Barrie over the next two nights that model is NOAA's HRRR, not a Canadian one.
- The free models can disagree very widely.
- Satellite cloud measurements over Barrie are free and go back years, so most of the testing can be done now, on past nights.
- The proposed result is one score, 0 to 100: the share of the dark hours expected to be usably clear.

## Where we start

The Tonight and Visual pages take Open-Meteo's "best match" total cloud, average it over the dark hours, and call a night clear enough at 60% clear or better.

This is what each model said for Barrie on the evening of 30 December (mean cloud, 7 pm to 6 am):

| Model | Cloud |
| --- | --- |
| HRDPS (Canada, 2.5 km) | 21% |
| JMA (Japan) | 32% |
| RDPS (Canada, 10 km) | 57% |
| **HRRR (US, 3 km), which the site shows** | **67%** |
| NBM (US blend) | 71% |
| ECMWF IFS (Europe) | 73% |
| MET Norway | 80% |
| Météo-France | 88% |
| ICON (Germany) | 90% |
| UK Met Office | 98% |
| GFS (US global) | 100% |

HRDPS makes it a good night (79% clear); the site makes it a poor one (33% clear). One night says nothing about which is right. Experiment 3 does.

## The score

For each dark hour, then averaged over the night:

**score = 100 × clear fraction × transparency factor × safety gate**

- **Clear fraction:** 1 minus cloud, from a blended and calibrated forecast. Thin high cloud may count for less than low cloud (experiment 5).
- **Transparency factor:** 1 normally, lower in wildfire smoke or heavy haze.
- **Safety gate:** 0 in rain, snow or wind that is unsafe for a mount.
- **Left out:** the Moon (the planner already handles it), seeing and dew (shown as notes).

0 means do not go. 100 means no cloud all night. A 50 can mean half the night clear or a coin toss, so two things should sit beside the score: the longest clear spell, and a confidence level.

Open choice: should smoke lower the score? This plan assumes it should.

## Forecast sources

All free to use.

| Source | How far ahead | Low, mid, high layers | Likely role |
| --- | --- | --- | --- |
| HRDPS (Environment Canada, 2.5 km) | about 2 days | yes | candidate |
| HRRR (NOAA, 3 km) | about 2 days | yes | candidate |
| RDPS (Environment Canada, 10 km) | about 3.5 days | yes | candidate |
| Météo-France | about 5 days | yes | candidate |
| GDPS, GFS, ECMWF IFS, ECMWF AIFS (AI), ICON, UK Met Office, JMA | 7 days or more | yes | candidates, and the far nights |
| NBM (NOAA's own blend) | 7 days or more | total only | candidate and yardstick |
| MET Norway | 7 days or more | yes, plus fog | probably close to ECMWF here; test before counting it twice |
| Ensembles: Canada, US, ECMWF, ICON, UK (18 to 51 runs each) | several days | total checked | confidence |
| Environment Canada seeing and sky transparency (GeoMet) | about 3.5 days | n/a | transparency and seeing |
| Aerosol and smoke: CAMS (through Open-Meteo), RAQDPS-FireWork (Environment Canada) | a few days | n/a | smoke |
| 7Timer | several days | n/a | GFS-based; a web page cannot call it directly |

**Not usable:** Astrospheric (its API is for paid members), Clear Sky Chart (apps need permission), and the NAM, Australian and Korean models (no data for Barrie through Open-Meteo).

**From the suggested list:** the UK radar-resolution model, Met Éireann, MeteoAlarm and EUMETSAT cover Europe. Environment Canada radar only says whether it is raining or snowing now.

**Terms:** Open-Meteo is free for non-commercial use, up to 10,000 calls a day, with credit (Tonight and Visual already give it). MET Norway asks apps to identify themselves and not to call it straight from a browser, so take it through Open-Meteo.

## Measuring what really happened

| Source | What it sees | Past data | Weakness |
| --- | --- | --- | --- |
| **GOES satellite cloud mask** | the sky over Barrie itself, about 2 km pixels, every 5 minutes | yes, free | can miss low stratus at night and thin cirrus |
| Toronto Pearson weather reports (80 km) | sky overhead, with a human observer adding detail | yes | far away |
| Muskoka airport reports (72 km) | automatic sensor | yes | never reported cloud above 24,000 ft in 4,931 reports, so it likely misses cirrus |
| Sub-exposures | stars and sky brightness at the exact site | nights already imaged | only nights someone chose to go out |
| Observation Log with a new "How cloudy was it?" field | the observer's view | from when added | few entries, subjective |
| All-sky camera or infrared cloud sensor | continuous, at one site | from when installed | hardware to buy |
| Global Meteor Network cameras | stars, nearest camera roughly 53 km | to be confirmed | have not confirmed that nightly star counts can be downloaded |

The satellite mask was test-read for Barrie (29 December, 02:01 UTC: cloudy, probability over 99%).

The closer stations (Barrie-Oro, 16 km; Egbert, 19 km) report weather but no sky cover. No cloud reports came back for Lake Simcoe, Midland or Borden. In the same three months that Muskoka reported nothing above 24,000 ft, Toronto listed 494 layers at 25,000 ft or higher.

## Experiments

### First: start a forecast logger

A daily job records what every source says about tonight, into a separate branch so it does not redeploy the site. It comes first because part of this cannot be filled in later: Environment Canada's seeing and transparency keep only about a day and a half of past runs. Open-Meteo does keep individual model runs (its Single Runs archive), but for most models only from April 2026, ECMWF from March 2024.

Built: `weather/log_forecasts.py`, run by the "Log weather forecasts" workflow on main. It saves to the `weather-log` branch.

### On past data

| # | Question | How | Result |
| --- | --- | --- | --- |
| 1 | What did the sky do? | Hourly night-time cloud fraction in a small box over Barrie from March 2024, from GOES-16 then GOES-19. Whole files are about 45 GB; reading only the Barrie pixels should avoid most of that. | the truth record |
| 2 | Can the truth be trusted? | Compare the satellite with Toronto and Muskoka, and check disagreements against subs. | how often the satellite is wrong at night |
| 3 | Which model is best here? | Open-Meteo's Previous Runs: what each model said 1 and 3 days ahead. Score average error, bias, false "go" nights and missed clear nights. Compare with today's method, the monthly climate average and "same as last night". Report the lake-effect months separately. | a league table |
| 4 | Does a blend beat the best model? | Plain average, fitted weights, then calibration. Fit on 2024 and 2025, judge once on 2026. | **the score** |
| 5 | Does high cloud matter as much as low? | Archived forecasts with layers (checked for 2024 and 2026). The satellite is weakest on thin cirrus, so judge with Toronto reports and star counts from subs. | layer weights; if the data is too thin, a value set by hand and labelled as such |
| 6 | When should the score be doubted? | Test whether disagreement between models predicts a bad forecast. | confidence level |
| 7 | Where is the go or no-go line? | For each cut-off, count good "go" nights and missed clear nights. | you choose the trade-off |
| 8 | Does the satellite beat the models for the next few hours? | Compare the pre-dusk picture, carried forward, with the forecasts. | build a live tonight view only if it wins (GitHub's scheduler can run late) |

Limits on experiment 3: total cloud only. HRDPS, RDPS and HRRR have 1-day forecasts only, NBM starts in 2025, AIFS in late 2025, and the UK Met Office has gaps.

### On new data

| # | Question | How |
| --- | --- | --- |
| 9 | Do the smoke, transparency and seeing forecasts mean anything here? | Compare them with star brightness and size in subs. |
| 10 | How good is the score at your own site? | "How cloudy was it?" in the Observation Log; later, perhaps an all-sky camera. |

## How we will know it worked

On 2026 data that the fitting never saw:

- fewer false "go" nights than today's method, while catching at least as many clear nights;
- among nights scored about 70, the sky was clear for about 70% of the dark hours.

## Limits

- The weights are fitted for Barrie. Other places would use them unchecked, although satellite and model data exist to fit them the same way.
- Beyond about 3 days the fine-scale models drop out. The score should show low confidence there, and beyond about a week climate odds are probably more honest than a forecast.
- There are about a thousand nights since March 2024, and neighbouring nights are alike, so small differences between blends will not be distinguishable.

## References

- [Open-Meteo terms](https://open-meteo.com/en/terms) and [pricing](https://open-meteo.com/en/pricing)
- [GOES clear sky mask](https://www.star.nesdis.noaa.gov/goesr/product_cp_clearskymask.php) and [notes on its limits](https://vlab.noaa.gov/web/towr-s/goes-csm)
- [MET Norway terms](https://docs.api.met.no/doc/TermsOfService)
- [Astrospheric API](https://www.astrospheric.com/dynamiccontent/api_info.php), [Clear Sky Chart rules](https://www.cleardarksky.com/csk/admin.html)
- [Global Meteor Network](https://globalmeteornetwork.org/data/)
