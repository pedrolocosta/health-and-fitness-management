# Health & Fitness Management — operating agreement

The project supports Pedro's transition to Data Science. It should not compete with the MBA or study routine. Work is organized as small, asynchronous milestones with no daily obligation; target learning tasks are approximately 15 minutes per week, without deadlines.

| Responsibility | Owner |
|---|---|
| Infrastructure, API integration, authentication, deployment, testing, security, backups, app UI and technical documentation | Development agent |
| Personal account sign-in/authorization or actions that require owner approval | Pedro, only when strictly needed |
| Analytical SQL, data wrangling with Python/Pandas, and interpretation of their results | Pedro, with review and hints from development agent |
| Supporting analytic database setup, synthetic examples, automated schema/quality tests, code review | Development agent |

## Stages and gates

1. Private Strava integration — agent prepares and verifies backend, safe read-only OAuth and export. No assignment until a real dataset or clearly labelled synthetic fixture is ready.
2. **Pedro learning task 01 (Python/Pandas)** — inspect the exported JSON; normalize records, inspect data types and missingness, identify duplicate activity IDs, convert source units. Agent supplies data dictionary, a starter notebook without solutions, expected output and a small time-boxed task; review before moving on.
3. **Pedro learning task 02 (SQL)** — query a prepared private analytical table; filter running activities, group by week and aggregate distance and time. Agent supplies an isolated database and checks, not the answers. Workloads exceeding 15 minutes become separate tasks.
4. Integrate validated calculations into the app and automate ingestion. Agent handles implementation. Preserve actual values and timestamps.
5. Apple Health integration — agent handles extraction setup when feasible; owner only grants necessary permissions. New datasets follow separate private validation before joins. Further analytical exercises are offered one at a time.
6. Portfolio — agent prepares reproducible public documentation using synthetic data only; Pedro interprets results. Never upload real personal health data, credentials or identifiers to the public GitHub repository.

**Current gate:** Strava backend source and mocked tests prepared. Account access, deployment, live authorization and export not verified. No learning task yet. Existing PWA remains untouched.
