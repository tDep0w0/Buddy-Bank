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
