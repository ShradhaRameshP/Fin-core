# Learner verification — Windows, 19 December 2026

This record summarizes terminal results supplied by the learner during project testing. Earlier captured development-workspace evidence remains in this directory and describes the original dependency versions. These are local verification results, not production or compliance certification.

| Check | Observed result |
|---|---|
| Backend API and AI regressions (Vitest 5.1.2) | 16/16 passed |
| Frontend tests (Vitest 5.1.2) | 2/2 passed |
| Analytics tests (pytest 8.4.1, Python 3.10) | 6/6 passed; one deprecation warning before JS dependency upgrades |
| Playwright Chromium browser tests | 3/3 passed after rebuilding Docker; fresh isolated Compose test project |
| npm dependency audit | 0 vulnerabilities reported after compatible fix and targeted upgrades |
| Next.js 16.5.3 production build | Compiled and TypeScript checked successfully |
| Docker Compose | All six services running; API, web, analytics, PostgreSQL and Redis healthy; worker running |

27 distinct automated tests passed. The separate development-workspace native PostgreSQL test run is not added to the distinct test count.

The original lockfile was upgraded to Next.js 16.5.3, Zod 4.6.7, Vitest 5.1.2, and audited transitive dependency versions. The frontend TypeScript JSX mode was changed to react-jsx; the Vitest config was renamed to .mts; Next.js output-file tracing uses fileURLToPath for Windows compatibility. The learner's supplied lockfile is the basis of this repository version. All data used for these tests was simulated.

Manual checks reported or shown by the learner include sign-in, wallet creation, transfer posting, activity, payment settlement/replay, dispute creation and resolution, statement CSV export, operations, AI assistant/approval, insufficient funds and unsafe-query handling. The finance reversal UI was not independently confirmed from a screenshot, but the backend reversal regression passed.

Still pending: current GitHub Actions result, hosted HTTPS staging, restricted access, external payment/notification provider sandbox, backup/restore drill and recorded demo. No real payment provider or external model is configured and no production-readiness claim is made.
