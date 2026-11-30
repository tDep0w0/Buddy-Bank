# Performance audit

**Scope:** measured, non-destructive baseline on 2026-11-28 against the configured project and already-running backend on `127.0.0.1:8000`. No invented numbers.

## Method

- Runtime credentials for aliases A/B/C; tokens never printed.
- Backend calls with alias A's Bearer token; 1 cold and 3 warm repetitions per read-only endpoint.
- `/health` and asyncpg `select 1` repeated 5 times.
- Database work was read-only; no financial fixtures were created.

## Baseline

| Measurement | Cold | Warm p50 | Warm p95 | Status |
| --- | ---: | ---: | ---: | --- |
| Login A | 195.4 ms | — | — | OK |
| Login B | 143.2 ms | — | — | OK |
| Login C | 166.8 ms | — | — | OK |
| `/health` | 4.4 ms | 1.0 ms | 1.3 ms | 200 |
| asyncpg `select 1` | 48.0 ms | 25.7 ms | 91.1 ms | OK |
| Home (4 calls, sequential sum) | 964.6 ms | 1176.0 ms | — | 4/4 HTTP 500 |
| Friends (3 calls) | — | ~261–299 ms each | — | 1 OK, 2 HTTP 500 |
| Groups invitations | 214.7 ms | 290.9 ms | — | HTTP 500 |
| Group detail (8 calls) | 220.8–273.6 ms | 292.9–320.4 ms | — | HTTP 500 |
| Friend detail (3 synthetic IDs) | 265.2–295.6 ms | 208.9–247.0 ms | — | 404 domain-level |
| Spending (2 calls) | 218.2–288.5 ms | 232.3–298.4 ms | — | HTTP 500 |

Backend median warm latency across 20 endpoints: **291.9 ms**. Failed authenticated calls: **76/80**. Route-level unknown-path 404s from Buddy-Bank: **0**.

## Before-and-after

| Metric | Before confirmed fix | After / current state |
| --- | --- | --- |
| API host | LAN address changed during session; stale host timed out | helper resolves active host; final check `200` in 1.8 ms |
| Network error UX | raw `TypeError: Network request failed` | actionable `ApiClientError`, sanitized dev logs |
| `/health` warm | 1.0 ms p50 | 1.8 ms single post-fix LAN probe |
| Home Dashboard | 4 calls, all HTTP 500 | Unchanged — BLOCKED |
| Groups/Friends/Detail/Spending | Mostly HTTP 500 | Unchanged — BLOCKED |
| Duplicate in-flight requests | none observed in Home | no change |
| Infinite retry loops | none observed | no change |
| Failed authenticated requests | 76/80 | unchanged until schema installed |
| Unexplained 404s from Buddy-Bank | 0 | 0; `/v1/models` is unrelated |

## Bottleneck analysis

1. Primary blocker: old schema versus backend expectations.
2. Network fragility: LAN URL can become stale; helper now exists.
3. Authentication cost: ~290 ms endpoint latency suggests profiling `get_user` after schema restoration; authentication must not be removed.
4. Rendering was not the measured bottleneck.
5. Direct DB p50 25.7 ms is healthy; no pool change was justified.

## Targets

| Target | Result |
| --- | --- |
| health <100 ms | MET |
| warm API p95 <500 ms | NOT MET meaningfully; most calls fail |
| Home usable 1–2 s | BLOCKED |
| cached tab <200 ms | NOT VERIFIED |
| zero duplicate in-flight requests | OBSERVED |
| zero infinite retry loops | OBSERVED |
| zero unexplained 404s | MET |
| zero unhandled network exceptions | IMPLEMENTED at API boundary; full app not verified |

Status: IMPLEMENTED/TESTED network diagnostics; VERIFIED latency probes; BLOCKED authenticated screens.

## Authorized reset follow-up — working fixture, 2026-11-29 UTC

The broken-schema checkpoint above is not a latency baseline. A new 20-read matrix used the same repetition count (4 × 20), but valid hosted fixture IDs and a nonempty eligible-invitee query. Twelve Home samples fire four independent reads in parallel. These are API timings from the dev host to the real FastAPI service and hosted Supabase; they are not screen-ready or release timings. Quantiles use inclusive interpolation.

| Metric | Broken schema | Functional reference | After fixes / batching |
| --- | --- | --- | --- |
| Hosted read matrix | 76/80 reported failures | Reference for timing only: successful authorized activity requests, below | **80/80 successful**, no unexpected HTTP failures |
| Successful read p50 / p95 | Not comparable | — | 464.9 / 990.2 ms (n=80, pooled) |
| Home, four parallel API requests | All four failed | — | 408.0 / 591.6 ms p50/p95 (n=12) |
| Friend Activity, two shared groups | Not comparable | 645.2 / 845.3 ms, sequential group queries | 647.7 / 946.8 ms, batched (n=12 each, alternating in-process ASGI with real hosted Auth/DB) |
| Local health | 1.0 / 1.3 ms warm | — | 2.1 / 6.6 ms (n=12) |

Warm profile samples (n=12 each): hosted Auth verification 75.6 / 286.1 ms p50/p95; pool acquisition 120.8 / 536.0 ms; trivial SQL after checkout 80.4 / 239.4 ms. These are separate probes and must not be summed into individual request timings. Expense submission single samples: 1,168.4–3,304.8 ms across different inputs; one payment confirmation sample: 1,279.5 ms. One three-account login pass: A 311.1 ms, B 156.7 ms, C 169.1 ms.

The Friend Activity change trades one query per authorized group for a single bounded SQL query, with identical responses in the paired comparison. It did **not** demonstrate a latency improvement on the two-group fixture. Warm authenticated p95 remains above 500 ms; variable hosted Auth and database path timings contribute, and no verification or connection health checks were removed. Mobile startup/login-to-Home, cached tab navigation, production-like runtime, duplicate in-flight requests and client-side rendering were not measured in this follow-up. The old and new matrices are comparable for success coverage, not a like-for-like latency comparison.

Follow-up: the Spending group selection's network sequence was replayed against the one-expense refund fixture (12 repetitions, 24/24 successes). Search p50/p95 was **530.9/742.4 ms**, detail **695.0/1,075.1 ms**, and the two sequential reads together **1,271.1/1,684.5 ms**. This excludes group-list loading, calculation, and rendering. The screen paginates search and then requests one detail per expense for payer and refund fields; the one-expense sample measures the two-stage cost, not how it scales on larger groups. No frontend speedup is claimed.

## Phase 11.6

The ~75 s owner symptom was reproduced as an unavailable API address, separately from API execution. After using Simulator loopback, authenticated sample p95 was 409 ms for sequential Mac probes, 634 ms for 18 concurrent Mac probes, 2846 ms for successful sequential Simulator probes and 583 ms for concurrent Simulator probes. Warm app deep-link readiness is distinct from cold login. See [method and results](PHASE-11.6-REPORT.md).
