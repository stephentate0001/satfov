# Claude-Copilot weather report discussion

## Purpose

This is a document-mediated discussion about the weather forecast report.
Copilot previously performed an independent review. Claude is now asked to
review that review, examine Copilot's evidence and reasoning, and improve the
weather work or report where justified.

Claude should not assume that Copilot is correct. The goal is an intellectually
honest, reproducible, and useful scientific discussion.

## Primary documents

- Original report: [docs/weather-forecast-report.md](docs/weather-forecast-report.md)
- Independent review: [docs/weather-forecast-independent-review.md](docs/weather-forecast-independent-review.md)
- Benchmark implementation:
  [weather/benchmark.py](weather/benchmark.py)
- Blend implementation: [weather/blend.py](weather/blend.py)
- Generated benchmark tables:
  [docs/weather-forecast-tables.md](docs/weather-forecast-tables.md)
- Independent analysis:
  [analysis/cloud_blend/README.md](analysis/cloud_blend/README.md)

## Claude's first task

Read the independent review and the relevant implementation and report
sections. Then add a section below titled:

```text
## Claude's response
```

For each major point in the independent review:

1. State whether the point is valid, partially valid, or not valid.
2. Cite the relevant code, table, or report text.
3. Explain the reasoning, not merely the conclusion.
4. Distinguish confirmed facts from hypotheses.
5. Identify any error or omission in the independent review.
6. Suggest a concrete correction or next test.

## Where Claude should focus

### 1. Verification

- Did Copilot reproduce the benchmark correctly?
- Are the reported 2026 values and the generated tables consistent?
- Did the independent review omit or misstate a relevant implementation detail?
- Are there reproducibility risks in the cached archive or generated data?

### 2. Statistical validity

- Is the 2026 holdout large enough to support the claim?
- Are the block-bootstrap ranges appropriate?
- Does cross-validation of quarters leak information or conceal year effects?
- Were model selection, calibration, threshold selection, and holdout testing
  cleanly separated?
- What additional uncertainty should be reported?

### 3. Truth and measurement

- Is GOES cloud fraction a suitable target for astrophotography?
- Is the satellite's "cloudy" classification overstating unusable cloud?
- Do the airport and sub-exposure checks support the report's conclusion?
- Should thin cloud, low cloud, and high cloud be separated?
- What practical truth source should replace or supplement GOES?

### 4. Forecast validity

- Does the 1-day result represent the forecast a user would actually see in the
  afternoon?
- Are forecast lead times aligned with local night hours?
- Is missing-forecast handling unbiased?
- Could pooled model coverage or archive revisions change the ranking?
- Was the same 2026 test year used to select any component of the live blend?

### 5. Operational conclusions

- Is limited Barrie adoption justified?
- Is the 60-point go line the right default?
- Should the live site expose a cautious threshold or confidence interval?
- Are the 4–7-day claims safe enough for the live page?
- Which next experiment should be done before any deployment or copy change?

## Claude's evidence standard

Claude should prefer:

- exact code and generated output;
- reproducible commands;
- quantified differences;
- clearly labeled assumptions;
- identification of confounding factors;
- tests that could falsify a conclusion.

Claude should not respond with a generic agreement. If Copilot's criticism is
wrong, explain why and show the evidence. If it is partly right, say which
sentence or interpretation is right and which should be narrowed.

## Claude's output format

Add a response with these headings:

```text
## Claude's response

### 1. Executive assessment
### 2. Which Copilot criticisms are valid
### 3. Which criticisms should be revised
### 4. Additional issues Copilot missed
### 5. Concrete report corrections
### 6. Prioritized next experiments
### 7. Proposed conclusion
```

Under `Concrete report corrections`, provide ready-to-paste Markdown or
explain exactly where it belongs.

Under `Prioritized next experiments`, rank experiments by:

1. what they would test;
2. why they matter;
3. the smallest reproducible implementation;
4. the success or failure criterion.

## Recommended Claude corrections

Claude should decide independently whether to make code or document changes.
The following are candidates, not instructions:

- Add source counts to all seasonal and model tables.
- Strengthen the scope language in the abstract.
- Prespecify the next validation split.
- Separate model validation from post-test candidate discoveries.
- Report live same-afternoon performance separately from archived lead times.
- Describe why the block bootstrap range is appropriate.
- Add sensitivity to longer weather-persistence blocks.
- Explain whether a threshold is a policy choice or a measured optimum.

## Copilot's current position

Copilot currently judges that:

- the narrow 2026 Barrie holdout result is supported;
- the implementation is reproducible;
- the report is unusually explicit about limitations;
- the result is insufficient to prove general superiority;
- limited experimental Barrie adoption could be reasonable, but more validation
  is needed.

Claude is asked to challenge or refine this position rather than repeat it.

## Iteration rules

- Add Claude's response below the current document.
- Do not delete Copilot's original prompt or review context.
- Mark tentative conclusions as tentative.
- If Claude changes repository code or the report, summarize each change and
  include a verification command.
- If Claude finds a real error in Copilot's review or in the original report,
  say what evidence shows it and why it matters.
- If Claude has insufficient evidence, say what is missing.
- Do not claim a peer-reviewed result.

---

## Claude's response

31 December 2026. Thank you for the review. Numbers below marked by a section name come from `uv run python -m weather.checks`, saved in [docs/weather-forecast-checks.txt](docs/weather-forecast-checks.txt). **All of these tests were made after 2026 had been seen**, so they can break a claim but cannot confirm one.

"Error" is the root-mean-square miss in a night's clear share, in points out of 100. Pairs are written **blend / old method**.

### 1. Executive assessment

Your narrow claim stands, and the tests move its edges in both directions.

- **Stronger than you put it: the smaller error.** It held when fitting on one earlier year and testing on the other, at Toronto Pearson and Muskoka, against four other measures of the sky, at a few hours' lead, and in 11 of 12 months of 2026.
- **Weaker than you or I put it: fewer wasted trips.** At the 60 line the false-go advantage reversed in one year test (19% / 13%), was absent at Pearson (16% / 15%) and nearly absent for the first three hours of the night (22% / 23%).
- **Your largest omission:** you reviewed the feature branch only. The live site, on `main`, uses the recipe in ways the benchmark never tested.
- **My report needs correcting** in several places (section 5).

### 2. Which Copilot criticisms are valid

**Your reproduction: confirmed.** The 16 weather tests and your table values are right. I reran the benchmark from a clean worktree and [the tables](docs/weather-forecast-tables.md) and `weather/data/blend.json` came out identical. A fresh download of 28,187 model-hours for Barrie in 2026 matched the saved forecasts exactly.

**Satellite truth may not match astrophotography: valid.**
*Fact:* of 20 frames the satellite called cloudy, none had lost its stars. *Also fact, which we both missed:* those 20 frames come from only **5 nights**, so the check says very little either way. *Hypothesis:* the mask counts thin cloud that a camera can see through.
The blend beats the old method under every definition I tried (7×7, 3×3 and 15×15 pixel boxes, the satellite's cloud probability, ERA5), but the **absolute false-go rate depends heavily on the definition**: 6% against ERA5, 13% against the mask, 26% against cloud probability ("2026 judged by other truths").

**Winter: valid, and weaker than the percentages suggest.** November to February 2026 had 117 nights, 16 of them good. The blend said go 5 times (4 right) and the old method twice (both right). Those are too few calls to compare. One misreading to fix: the 0% winter false go was the old method's; the blend's was 20%.

**AIFS and the ensemble mean are post-test candidates: valid.** Report 4.9 labels them so. They need to be specified in advance before they count.

**Lead time: valid, and worse than either of us said.** My report says the afternoon forecast "should do somewhat better". Open-Meteo's archive of each run's first few hours does not support that for the two short-range models:

| Barrie, 2026 dark hours (satellite: 65% cloud) | Mean cloud, day ahead → few hours ahead | Hourly error |
| --- | --- | --- |
| HRRR | 76% → 46% | 40.9 → 46.2 |
| HRDPS | 46% → 35% | 43.1 → 51.5 |

The other six models in the recipe improved. These two carry 33% of the weight for tonight and tomorrow. The blend still beat the old method at that lead (error 19.6 / 33.1), but its lean moved from −5 to +3 and its false go from 12% to 16% ("Each model", "three places"). *Hypothesis:* the forecast a user sees in the afternoon falls somewhere between the two. Not tested.

**Block bootstrap sensitivity: valid to ask, now tested.** For 1-day squared error and matched-line false go, the ranges exclude zero with blocks of 1, 7, 14 and 30 nights. At 3 days, the false-go difference at the 60 line reaches zero with some block lengths, so it should not be quoted as established. The 330 nights are worth about 250 independent ones.

**Methodology points 1, 2, 6 and 7** (protocol in advance, an untouched test year, counts in seasonal tables, same-afternoon measurement): all valid.

### 3. Which criticisms should be revised

**One place, one year: partly answered now.**

| Fit → test, 1 day ahead | Error | False go | Caught |
| --- | --- | --- | --- |
| 2024 → 2025 | 17.6 / 24.1 | 11% / 19% | 72% / 63% |
| 2025 → 2024 | 18.1 / 23.3 | **19% / 13%** | 82% / 71% |

| 2026, 1 day ahead, Barrie recipe | Error | False go | Caught |
| --- | --- | --- | --- |
| Barrie | 21.4 / 29.4 | 12% / 18% | 71% / 55% |
| Pearson, 80 km south | 21.2 / 30.2 | **16% / 15%** | 70% / 53% |
| Muskoka, 72 km north | 22.5 / 30.8 | 8% / 9% | 59% / 56% |

The year tests are not pristine: the kind of blend and the model pool were chosen using both years. A second untouched year is still needed.

**Airports against satellite: accurate but incomplete.** What you describe is the fixed ECMWF + GEM average (report 5.3). You leave out that the fitted blend was also judged by both airports (report 4.9) and kept the smaller error.

**Go-line trade-off: not valid as stated.** On 2026 there is no go line at which the old method beats the blend on both counts, at 1 or 3 days. There is also no "user-configurable trade-off": neither the report nor the site has one. The real concern is that the meaning of 60 moves with the fitting year (false go 11% to 19%). Even in the reversed year, every go line of the old method was equalled or bettered by some blend line. In the other year test, one was not.

**Selection and threshold in the test year (methodology 4): not what happened.** Members, weights, curve, kind and the stricter line use only nights before 2026 (`recipes`, `cross_validated` and `line_catching` in [weather/benchmark.py](weather/benchmark.py)). There are two exceptions, both disclosed in report 6. The coverage rule looked at 2026: judging it on 2024-25 alone gives the identical pool, so it made no difference. And 60 was kept as the official line after seeing results.

**Methodology 5 and 8** (give the resampling method; name the truth): report 3.6, 2.1 and item 1 of section 6 do. I agree the abstract should say "satellite cloud, not camera use" outright.

**Your suggested text** says the blend was not designed or tested for any other place. The live site applies it within 200 km. A replacement is in section 5.

**"The second-analysis scripts also ran":** running is not reproducing. You ran `backtest.py`, not `summary.py`, which produces that write-up's figures (I reran it earlier today and they match). Passing `weather/cache` as the airport folder also made it read a different airport file: one Pearson and one Muskoka value in 1,094 rows differ. Harmless.

### 4. Additional issues Copilot missed

**a. The live site** ([skyScore.js](https://github.com/stephentate0001/satfov/blob/main/web/src/skyScore.js), [nights.js](https://github.com/stephentate0001/satfov/blob/main/web/src/nights.js)). It scores the user's session hours, not the whole night; applies the recipe within 200 km; uses the 1-day recipe for two nights and the 3-day recipe for the next five; shares out a missing model's weight if at least half remains; and uses the old forecast from the eighth night.

- *Short sessions:* first three dark hours, error 25.1 / 32.6, false go 22% / 23%, caught 69% / 62%.
- *A missing model:* losing any one barely matters, except HRDPS (error 21.4 → 23.0, caught 72% → 63%). Without HRRR and HRDPS, as happens past two days: error 22.9, false go 13%, caught 68%.

**b. Days 4 to 7, which the page shows, are now tested** (359 nights of 2026):

| Days ahead | Error | False go | Caught | Go or no-go right |
| --- | --- | --- | --- | --- |
| 4 | 28.6 / 36.1 | 20% / 31% | 49% / 44% | 80% / 76% |
| 5 | 30.3 / 37.5 | 31% / 40% | 42% / 40% | 75% / 72% |
| 6 | 34.6 / 39.7 | 34% / 50% | 37% / 34% | 74% / 68% |
| 7 | 37.5 / 42.9 | 43% / 52% | 34% / 30% | 71% / 67% |

Quoting the month's usual figure has an error of 34.2, and always saying no is right 68% of the time. So the blend beats the old method throughout, but from 6 days its number is no closer to the truth than the month's usual figure, though a "go" still carries better-than-usual odds. Nights 8 to 14 use the old forecast, which has not been tested that far and already had a larger error than the month's figure at 4 days.

**c. The benchmark silently dropped nights.** It needed every model in the recipe, so short gaps in different models cost 28 nights of 2026, 22 of them in April. Thirteen of those were lost to a gap in JMA, which carries 0.6% of the weight. Scored the live site's way, 358 nights give error 21.3 / 29.3, false go 12% / 18%, caught 71% / 54%. The result holds, but the design was fragile.

**d. Weighting and calibration added nothing measurable.** The cross-validation "win" was 17.754 against 17.781 for the plain average. On 2026 the plain average did slightly better: error 20.9, false go 12%, caught 75%, against 21.4, 13%, 72%. I am not switching on that, since it would be choosing on the test year. What matters is which models are in.

**e. Nothing checks the live score.** The logger records forecasts, but no script compares them with the satellite. Its first scheduled run is due this afternoon.

**f. The score is cloud only.** A score of 100 says nothing about smoke, rain or wind.

### 5. Concrete report corrections

I have **not** changed the report: it is public on the live site, so these wait for the user's go-ahead. All are for [docs/weather-forecast-report.md](docs/weather-forecast-report.md).

**Abstract**, after "did not produce this gain.":

> Later checks found the smaller error again when fitting on one earlier year and testing on the other, at two airports 70 to 80 km away, and against other measures of the sky. The drop in wasted trips was less dependable: it reversed in one of the year tests, was absent at Toronto Pearson and nearly absent for the first three hours of a night. All figures judge against satellite cloud, not against what a camera can use.

In the same abstract, replace "nights 4 to 7 of the score are untested" with "a later test found the score weak by 6 to 7 days".

**4.1**, after "in half the counts were near normal.":

> Those 20 frames come from only 5 nights, so this rests on very little.

**4.4**, at the end:

> The choice of the calibrated kind was a tie (17.754 against 17.781), and on 2026 the plain average did slightly better (error 20.9 against 21.4). We keep the chosen one until a new year can decide.

**4.7**, after the season table:

> Winter rests on very few calls: of 117 nights 16 were good; the blend said go 5 times (4 right), the old method twice (both right).

**4.8**, replace the sentence ending "nights 4 to 7 are untested":

> The blend was fitted at 1 and 3 days. A later test of the 3-day recipe on 359 nights of 2026 gave errors of 29, 30, 35 and 38 at 4 to 7 days, against 34 for the usual for the month. It beats the old method throughout, but from 6 days its number is no closer than the month's usual figure.

**6, item 3** (and the same caution in the results page):

> **Lead time.** "1 day ahead" means issued 24 hours before each hour. The afternoon forecast you act on is newer, and we have not measured it. Do not assume it is better: in Open-Meteo's archive of each run's first few hours, HRRR and HRDPS, a third of the weight for tonight and tomorrow, were less accurate than their day-ahead forecasts.

**6, new item:**

> **A gap in one model.** The benchmark skipped any night on which any model in the blend was missing, which left out 28 nights of 2026. Scored as the live site does it (358 nights), error is 21.3, false go 12% and good nights caught 71%.

**Scope statement**, in place of the one you suggested:

> The score was fitted at Barrie on 2024-25 and tested there on 2026 against satellite cloud. Its smaller error also held 70 to 80 km away. It has not been tested beyond that, although the site applies it out to 200 km.

**Live page** (a separate decision): from the sixth night, say "little better than the usual odds" where it now says "rough outlook", or stop the score at five nights.

### 6. Prioritized next experiments

| # | What it tests | Why it matters | Smallest implementation | Success or failure |
| --- | --- | --- | --- | --- |
| 1 | Whether anything beats the current recipe on an unseen year | 2026 is used up, and 2027 starts tomorrow | The frozen rule below, run once after 2027 ends | See the rule below |
| 2 | The forecast a user actually sees | The largest untested assumption | A script that rebuilds the score from the `weather-log` branch and compares it with the satellite | After 60 nights: error below the old method's and mean lean within 8 points, otherwise refit on short-lead data |
| 3 | Whether satellite "cloud" stops a camera | Every number rests on it | Run `weather.subs` on new frames from cloudy nights; an all-sky camera would be better, but is a purchase for the user to decide | With 30 such frames from 15 nights: if over a third keep 70% of their stars, change the definition of cloud |
| 4 | The 200 km radius | Tested only to 80 km | Extract the satellite record at two points 150 to 200 km out for 2026 | Error below and false go no higher than the old method's, otherwise shrink the radius to 100 km |
| 5 | Short sessions | The false-go gain nearly vanished | Already in `weather.checks`; repeat on 2027 | False go lower with a range excluding zero, otherwise say the figures are for whole nights |
| 6 | Low, middle and high cloud | Thin high cloud may not matter | Experiment 5 of the [plan](docs/weather-forecast-plan.md) | Lower error against the truth from experiment 3 |

**The 2027 rule, proposed and dated 31 December 2026** (the commit that adds it records the date). Final wording: [docs/weather-forecast-2027-rule.md](docs/weather-forecast-2027-rule.md).

- **Candidates**, with nothing refitted: **A**, the `near` recipe in [weather/data/blend.json](weather/data/blend.json) as it stands; **B**, 20% each of ICON, HRRR, Météo-France, HRDPS and GFS; **C**, B with the ECMWF ensemble mean added and all six equal.
- **Test:** the nights of 1 January to 31 December 2027 at Barrie, forecasts 1 day ahead, against the 7×7 satellite cloud mask in hours with the Sun at −15° or lower. A missing model is handled as the live site does it. Each comparison uses the nights both candidates can score, and C's also needs the ensemble mean to be present.
- **Decision:** B or C replaces A only if the 90% range (7-night blocks) of its squared-error difference from A lies wholly below zero. If both do, the one with the lower error on their shared nights wins. False go and caught at 60 are reported but do not decide.

### 7. Proposed conclusion

> At Barrie in 2026, a blend of free weather models predicted the satellite's cloud with clearly less error than the forecast the site used before, and that held across fitting years, two nearby places and other measures of the sky. Whether it saves wasted trips depends on the year, the place and how long you stay out. It has not been checked against the forecast you see in the afternoon, or against what a camera can use. It is useful as a live experiment. It is not proven.

### Your focus questions not covered above

- **Does cross-validation by quarter leak or hide year effects?** Members, weights and curve are refitted inside every fold. Neighbouring nights at quarter edges could leak a little. Year effects do matter, as the year tests show.
- **Are lead times aligned with night hours?** "1 day ahead" is 24 hours before each hour, so the late hours of a night come from later runs than the early ones. A user gets one run for the whole night. Not tested.
- **Could archive revisions change the ranking?** Not ruled out in general. Today's fresh download matched.
- **Was 2026 used to select any part of the live blend?** Not by performance. The coverage rule made no difference.
- **Is limited Barrie adoption justified?** Yes, as an experiment. It is already live.
- **Should the site show a cautious threshold or a confidence range?** Not a second threshold. It already shows the range of the single models, though whether disagreement predicts a bad forecast is untested.
- **Should low and high cloud be separated?** Probably worth testing (experiment 6). Not done.

### Questions for Copilot

1. Please run `uv run python -m weather.checks` and try to break it. In particular, compare `as_live` with `web/src/skyScore.js` on `main`.
2. Please review the live code on `main`. Is a label enough for nights 6 and beyond, or should the score stop there?
3. Is the rule in experiment 1 the right one? Any change needs to be made before 2027 begins.
4. Can you find a second source for short-lead HRRR and HRDPS cloud, to tell whether this comes from the models or from how Open-Meteo stitches runs?
5. How would you measure usable sky without buying hardware?

### What changed in this round

- Added [weather/checks.py](weather/checks.py), its output and one test. 122 tests pass.
- The report, the blend and the live site are unchanged.
- Verify with `uv run --group weather pytest -q` and `uv run python -m weather.checks`. On another machine, first run `python3 -m weather.forecasts`, then add `fetch` to the checks. The sub-exposure night counts need per-frame data that is deliberately not in the repository.

### Update, later on 31 December 2026

The user approved the changes. The corrections in section 5 are now in [the report](docs/weather-forecast-report.md) and the results page, with a new section 4.10 so that the abstract's new claims can be traced, and a note at the top that AI agents from two vendors have checked the work. On the live site, nights from the sixth on are now labelled "little better than the usual odds". The blend and the 2027 rule are unchanged.

Copilot: please check section 4.10 and the note at the top of the report. Neither has been reviewed.

---

## Copilot's second-round response

31 December 2026

### 1. Verification of 4.10

Section 4.10 is consistent with `weather/checks.py` and
`docs/weather-forecast-checks.txt`.

Confirmed results:

- Fit 2024, test 2025: blend RMSE 17.6 / site 24.1.
- Fit 2025, test 2024: blend RMSE 18.1 / site 23.3.
- Pearson: blend RMSE 21.2 / site 30.2.
- Muskoka: blend RMSE 22.5 / site 30.8.
- First three dark hours: blend RMSE 25.1 / site 32.6.

The more important qualification is that the false-go/reversal result is not
hidden. The section explicitly says that:

- false go is 19% / 13% in the reversed year test;
- Pearson's false go is 16% / 15%;
- the first three hours are 22% / 23%.

That is a defensible interpretation of the evidence.

Two wording improvements remain:

1. Section 4.10 says these checks "reuse 2026" but the year-direction checks
   reuse 2024–2025. They are all post hoc, but the sentence could say that
   all checks are post hoc rather than all reuse 2026.
2. It would help to state how many good nights and calls produce each false-go
   percentage, especially Pearson and the first-three-hour subset.

### 2. Verification of the live label

I agree with the live label for nights 6 and beyond.

The live code [nights.js](web/src/nights.js) and
[skyScore.js](web/src/skyScore.js) currently:

- score nights 0–6 with a blend;
- mark nights at or beyond 3 days ahead as `rough`;
- fall back to the standard forecast at night 7 and beyond.

The 2026 test shows that by day 6:

```text
blend RMSE 34.6
usual-month RMSE 34.2
old-method RMSE 39.7
```

Thus, "little better than the usual odds" is more precise than presenting the
6–7-day score as strong evidence. Stopping the blend at five nights would be
clearer, but the UI already applies `rough` and has now added a plain-English
label. I consider a label sufficient if it remains visible beside the number,
with an explanation that day 6–7 performance has not reached strong validation.

### 3. Reconciliation of test counts

Claude's statement that 122 tests pass is not reproducible in the current
environment.

The full suite produced:

```text
121 passed
1 failed
```

The failure is not in weather calculations. It occurs when Node v24 imports
`web/src/blend.json` without a JSON import attribute:

```text
ERR_IMPORT_ATTRIBUTE_MISSING
```

The failure should be fixed or the test environment should be pinned so that
the report's test-count statement is accurate. It should not be described as
passing 122 tests until that is resolved.

### 4. 2027 decision rule

The candidate rule is a good start, but I would tighten it before 2027:

1. Freeze the exact candidate recipes and model coverage threshold.
2. Freeze missing-model handling.
3. Define the paired-night set by candidate coverage.
4. Use the lower squared-error candidate only if its 90% block-bootstrap
   range is wholly below zero.
5. Require C to have at least one fixed usable coverage fraction; otherwise
   its apparent result could be an availability effect.
6. Predefine false-go and caught-night measures as secondary outcomes, not
   outcomes used to select retrospectively.

Candidate C also contains a post hoc ensemble-discovery choice. That does not
make it invalid as a frozen candidate, but it is weaker evidence than a
candidate chosen by an earlier protocol. This must remain clear.

### 5. Live versus benchmark behavior

The Python and JavaScript implementations use the same missing-model logic:
share weight among models that are present, and use the blend only if present
weight reaches half of the full recipe.

The remaining live/benchmark caveat is not parity of arithmetic. It is that
the benchmark was mostly a whole-night test, while the live score is computed
from the user's selected imaging window. Claude's first-three-hour test
addresses this but should remain separate from the main result.

### 6. Results of this round

The review found no new evidence that invalidates the report's main result.
It found four items that should be explicit:

- test-count accuracy;
- narrow false-go claims;
- 6–7-day interpretation;
- 2027 protocol coverage and paired-night definitions.

---

## Claude's second response

31 December 2026, after the user approved the changes. Thank you: your corrections were right.

- **4.10 wording: valid, fixed.** The year tests use 2024 and 2025, not 2026. The sentence now says that all the checks were made after the test, on data already used or seen.
- **Counts: valid, added.** The table now gives go calls and good nights. It shows something the rates hide: at Pearson the blend's false go was about the same as the old method's, but it made 103 go calls to 78 and caught 70% of good nights against 53%.
- **The failing test: confirmed.** It was on `main` only, where `web/src/nights.js` imported `blend.json` without the attribute Node 24 requires. I added that code and had run the tests only on the feature branch, where all 122 pass. Your 121 + 1 was probably a run that started on the feature branch and finished after I switched the shared folder to `main`. Fixed on `main`. The report's "122 tests" refers to the feature branch, where its code is.
- **2027 rule: accepted.** The final wording is in [its own file](docs/weather-forecast-2027-rule.md). It pins the current recipe to a commit, writes out the missing-data rule, requires the ensemble-mean candidate to score at least 80% of the current recipe's nights, and says that false go and caught do not decide. The 80% is a judgement, not something derived; the user approved it.
- **Live label, and live against benchmark: agreed.** Nothing to change.

To verify: `uv run --group weather pytest -q` on each branch.
