# Calisthenics Progress

A mobile-first, installable Progressive Web App for calisthenics training and a future longitudinal Data Science portfolio project.

## Features
- Current focus: reach 10 strict pull-ups, with a Wednesday dip session for maintenance.
- Every training day is structured as one main exercise and two paired combinations, five movements overall. Each pair combines pull-up practice or supporting pulling/grip work with leg or core work.
- From December 28, 2026: Monday strict pull-ups; Combo 1 band-assisted pull-ups + bodyweight split squats; Combo 2 scapular pull-ups + dead bugs.
- Wednesday: straight-bar dips; Combo 1 strict pull-ups + supported single-leg calf raises; Combo 2 band-assisted pull-ups + glute bridges.
- Stage 1 includes 30 strict reps and 16 band-assisted reps per week, tracked separately. Use only a suitable pull-up-assistance band and an approved, securely installed bar; inspect equipment before use. The preceding week's plan and logs are preserved.
- Friday: strict pull-ups; Combo 1 inverted rows + bird dogs; Combo 2 scapular pull-ups + dead bugs. Light core work before the Sunday run.
- Each pair alternates movements for the specified rounds, with a three-minute rest between rounds and a 90-second rest between blocks. Begin with one round if recovery requires it. The alarm and per-exercise logging remain intact.
- Running support exercises follow moderate, self-paced progression; reduce or skip them if recovery or running quality suffers. See [running economy meta-analysis](https://pubmed.ncbi.nlm.nih.gov/38165636/) and [University of Iowa runner strength guidance](https://uihc.org/health-topics/running-smart-injury-free-miles).
- Self-paced progression across four stages, starting with 30 strict pull-ups per week. Advance only with controlled repetitions, at least two reps in reserve and good recovery. No deadline.
- Prior muscle-up, handstand and general strength sessions remain in history.
- Per-set logging, completion tracking, technique notes and Sunday run checklist.
- Pull-up progress and optional dip assessments, stage targets, weekly strict-rep totals, and historical assessments.
- Local JSON export and restore, offline support, iPhone Home Screen installation.

## Baseline
| Metric | Initial baseline | Initial target |
|---|---:|---:|
| Strict pull-ups | 7 | 10 |
| Dips | 11 | Maintenance |
| Push-ups | 15 | Paused |
| Wall handstand (seconds) | 20 | Paused |

The baseline is a seed assessment, not a logged workout. Goals are provisional and progression depends on technique, comfort and recovery rather than hard deadlines.

## Run and deploy
To test locally, run `python -m http.server 8000` from the repository root and visit `http://localhost:8000`.

To deploy on Cloudflare Pages: in the Cloudflare dashboard choose **Workers & Pages → Create → Pages → Connect to Git**, select `pedrolocosta/health-and-fitness-management` and branch `main`, set **Framework preset: None**, leave **Build command** blank, and use the repository root (`/`) as the output directory. After deployment, open the HTTPS website in iPhone Safari → Share → Add to Home Screen.

## Privacy and limitations
The application stores data in browser `localStorage`. It does not sync across devices. Clearing website/app data may delete records; export backups regularly. Do not commit workout backups or sensitive health data to this public repository. This is a personal training tracker, not medical guidance.

## Data Science roadmap
1. **Instrumentation:** stable exercise/session IDs, precise workout timestamps, variants, assisted effort, reps, hold durations, RPE and validation.
2. **Data engineering:** opt-in anonymized exports; Pandas preprocessing and reusable schema checks; missing values and deduplication.
3. **Exploratory analysis:** frequency, workout volume, adherence, strength trends and learning curves using Pandas, NumPy and Matplotlib.
4. **Statistics:** describe variability and uncertainty; compare phases carefully without inferring causation from an observational personal dataset.
5. **Optional ML:** once there are enough reliable sessions, compare time-aware baseline forecasts to simple models and avoid temporal leakage.
6. **Portfolio:** notebooks, data dictionary, reproducible environment, unit tests, and synthetic sample data for public demonstration.

### Prospective schema
`session_id`, `performed_at`, `exercise_id`, `variation`, `set_number`, `reps`, `hold_seconds`, `perceived_effort`, `session_notes`.

**Principle:** collect actual data first. Do not imply predictive accuracy before it has been evaluated.
