# Local verification record — 19 December 2026

The following results were actually executed in the development workspace on synthetic data.

| Suite | Result |
|---|---|
| API + AI regression using PGlite | 16/16 passed (8 API, 8 AI) |
| Native PostgreSQL 16.16 API integration | 8/8 passed, plus 8 AI regressions re-run using embedded SQL |
| Frontend Vitest / React Testing Library | 2/2 passed |
| Python pytest + HTTPX/FastAPI | 6/6 passed |
| Playwright Chromium | 3/3 passed, including desktop/mobile and transfer → replay → operations → Python risk analytics |
| Next.js optimized production build and TypeScript check | Passed |

**27 distinct automated tests passed**. The API suite was run again against native PostgreSQL 16.16, so those repetitions are not counted as additional unique tests. Browser screenshots show the working seeded dashboard and operations reconciliation after a simulated transfer and payment. Actual native PostgreSQL server log showed deferred rejection of unbalanced ledger and immutable update (intentional failing-path tests). Golden evaluation initially identified hash collision with irrelevant terms; retrieval now requires shared meaningful lexical evidence in addition to vector similarity; regression passed. Browser full-flow testing exposed a label locator issue; explicit aria-labels were added and tests passed.

Environment: Node 24.24.0, Python 3.12.16, Next.js 15.5.31, native PostgreSQL 16.16, Chromium headless via temporary test-only browser dependency. The Python local environment had FastAPI 0.141.1 / Pydantic 2.13.4 / HTTPX 0.28.1; Docker requirements have separate pinned versions and require their own run. Two dependency deprecation warnings did not prevent Python success. Docker daemon, actual external provider/model accounts, GitHub-run CI, HTTPS deployment, external backups and review/approval settings are not verified. No production or regulatory claims.
