# Weather forecast: results of the first experiments

31 December 2026. A summary; the [full report](weather-forecast-report.md) has the methods, figures and checks. Covers the logger and experiments 1 to 4 of the [plan](weather-forecast-plan.md). Full tables: [weather-forecast-tables.md](weather-forecast-tables.md). The score is now on the live site's target pages.

## In short

- A blend of models, calibrated against the satellite, was clearly better than what the site does now, on a year it was not fitted to.
- A score of 0 to 100 now means roughly what it says.
- Canada's models are much too hopeful about clear skies at Barrie.
- Winter nights remain hard: they are mostly cloudy and good ones are often missed.

## The blend against the site today (2026, forecasts made 1 day ahead)

330 nights. "Go" means at least 60% of the dark hours clear.

| | The blend | Site today |
| --- | --- | --- |
| Average miss in clear share, points out of 100 (root mean square) | 21.4 | 29.2 |
| Nights called "go" that were not | 13% | 19% |
| Good nights caught | 72% | 57% |

A stricter go line of 69 gives 5% false "go" while catching 56% of good nights.

Averaging forecasts can look better just by hedging toward the middle, so two controls were added: today's forecast calibrated the same way (26.9 points) and today's forecast mixed with the usual for the month (27.5). The blend beats both by a wide margin, so the gain comes from combining models.

Forecasts made 3 days ahead: 25.0 points against 31.8, false "go" 16% against 21%, good nights caught 57% against 50%.

## Does a score mean what it says? (2026)

| Score | Nights | Share of the dark hours that were clear |
| --- | --- | --- |
| 0 to 20 | 161 | 12% |
| 20 to 40 | 49 | 32% |
| 40 to 60 | 33 | 53% |
| 60 to 80 | 49 | 76% |
| 80 to 100 | 38 | 92% |

## What goes into the score

**Nights 1 and 2** (weighted, then calibrated):

| Model | Weight |
| --- | --- |
| Météo-France | 24% |
| ICON (Germany) | 22% |
| HRRR (US) | 21% |
| HRDPS (Canada) | 13% |
| GFS (US) | 12% |
| MET Norway | 6% |
| RDPS (Canada), JMA | 3% together |

**Nights 3 to 7:** a plain average of ICON, Météo-France, GFS and MET Norway.

Each was chosen by its error on 2024 and 2025 quarters it had not been fitted to.

## The models on their own

Forecasts made 1 day ahead. "Lean" above zero means it expects more clear sky than there is.

| Model | Error 2024-25 | Lean 2024-25 | Error 2026 | Lean 2026 |
| --- | --- | --- | --- | --- |
| ICON | 22.4 | -3 | 27.1 | -8 |
| Météo-France | 22.8 | 0 | 25.7 | -4 |
| GFS | 23.5 | -3 | 26.6 | -7 |
| Site today (HRRR, then GFS) | 23.7 | -5 | 29.3 | -9 |
| MET Norway | 28.9 | +14 | 24.5 | 0 |
| ECMWF IFS | 29.3 | +15 | 24.5 | -2 |
| JMA | 32.4 | +13 | 31.5 | +13 |
| HRDPS | 34.7 | +21 | 33.5 | +20 |
| GDPS | 34.9 | +23 | 32.4 | +20 |

- No single model stays on top: ECMWF's lean vanished in 2026, so models do change and the weights should be refitted once or twice a year.
- ECMWF's AI model and ensemble mean were left out for short records. On the same 2026 nights the AI model's error was 21.7 against the blend's 21.4, and the ensemble mean's 21.3 against 20.0. Both should be offered to the next fit.

## The measured record

9,516 dark hours at Barrie from January 2024, from the GOES clear sky mask: 28% clear, 9% partly, 63% cloudy. The share of dark hours clear by month runs from 10% (December) to 59% (July).

**Against airport reports** (read at each airport's own position):

| | Toronto Pearson | Muskoka (automatic) |
| --- | --- | --- |
| Agreement when both say clear or cloudy | 94% | 91% |
| Station cloudy, satellite clear | 3% | 4% |
| Station clear, satellite cloudy | 9% | 15% |

The higher figure at Muskoka is expected, since its sensor misses very high cloud. The cloudy winters are real: from November to February Pearson reported clear in 22% of dark hours and the satellite 21%.

**Against sub-exposures** (185 frames, 17 nights; stars counted against the best frames of the same setup): when the satellite said clear, stars had vanished in 1 of 131 frames. When it said cloudy (20 frames), stars were never gone, and half had near-normal counts.

## Cautions

- **Thin cloud.** The satellite may count cloud that barely affects imaging. Models that ignore thin high cloud, possibly including the Canadian ones, would then be less wrong than they look. Experiment 5 tests this.
- **Lead time.** These tests use forecasts made a full day ahead. The one you act on, that afternoon's, has not been measured. Do not assume it is better: in Open-Meteo's archive of each run's first few hours, HRRR and HRDPS were less accurate than a day ahead. The logger collects it.
- **Winter.** November to February 2026: the blend caught 25% of good nights (site today 12%), and 20% of its "go" nights were not (site today 0%, on very few calls).
- **One test year, one place.** The weights are fitted for Barrie and judged on 2026. The smaller error held 70 to 80 km away; the drop in false go did not always (section 4.10 of [the report](weather-forecast-report.md)).
- One night proves nothing on its own, but as an example: for the night of 30 December the logged evening forecasts said 79% clear (HRDPS), 30% (site method) and 18 (blend). The sky turned out 6% clear.

## Running it

| Command | What it does |
| --- | --- |
| `uv run python -m weather.score` | score for tonight and the next six nights |
| `uv run --group weather python -m weather.goes` | rebuild or extend the satellite record |
| `python3 -m weather.forecasts` | download past forecasts (slow; also runs on GitHub via `weather-fetch.yml`) |
| `uv run python -m weather.benchmark` | rank, fit and judge; rewrites the tables and `weather/data/blend.json` |
| `uv run python -m weather.airports` | check the satellite against airport reports |
| `uv run --group weather python -m weather.subs FOLDER` | check the satellite against sub-exposures |

Data: NOAA GOES-16 and GOES-19; Open-Meteo (CC BY 4.0) and the weather services whose models it serves; airport reports from the Iowa Environmental Mesonet.

## Next

1. Done: the score is on the site's target pages. The longest clear spell is not shown, being untested.
2. Experiment 5 (thin and high cloud), 6 (when to doubt the score), then smoke, transparency and seeing.
3. Refit with the two ECMWF models added.
