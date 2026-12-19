# FinCore — Digital Wallet, Ledger & Payment Processing

Educational full-stack project for the Orion LMS / technical skills evaluation. All users, balances, payments, provider events and notifications are simulated. Do not use real banking details.

## What is implemented

- Customer sign-in, account creation, multiple virtual wallets, saved beneficiaries, atomic transfers, history and CSV statements.
- Payment intents, signed sandbox webhooks, repeat events, mismatched and failed settlements, refunds and compensating reversals.
- Support dispute workflow; operations risk/reconciliation/audit; finance approval and reversal.
- Immutable double-entry SQL ledger: canonical wallet locking, integer paise, unique idempotency keys and deferred two-entry constraint.
- Python FastAPI service for Decimal fee/interest calculation, statement totals, reconciliation, risk summaries and deterministic ingestion/retrieval.
- Grounded policy and wallet assistant with citations, configurable OpenAI-compatible provider, deterministic fallback, feedback, and persisted dispute agent requiring human approval.
- Next.js App Router, TypeScript, Tailwind, TanStack Query; Express, Zod and pg; PostgreSQL/Redis/BullMQ/Docker Compose; test suites, CI templates, API docs, architecture, deployment guide and assessment mapping.

## Quick start on Windows (recommended: Docker)

1. Clone this repository (or extract the project ZIP) and install/start Docker Desktop. Open **PowerShell** in the folder containing this README and docker-compose.yml.
2. Run:

```powershell
Copy-Item .env.example .env
docker compose config
docker compose up --build -d
docker compose ps
```

Wait until API, frontend, database, Redis and analytics are healthy (worker is running). Docker pulls images; the first build may take several minutes.
3. Open **http://localhost:3000**. API runs on http://localhost:4000/api/v1. Health: http://localhost:4000/health and /ready. OpenAPI: http://localhost:4000/openapi.json.
4. Sign in using only the synthetic demo accounts below. If you changed DEMO_PASSWORD or DEMO_OTP before seeding, enter those values manually. Seed records run only on fresh demo DB.
5. View logs: `docker compose logs -f api web analytics worker`. Stop without deleting data: `docker compose down`. ONLY to reset synthetic data, `docker compose down -v` removes the database and cache volumes; then rebuild.

## Alternative: local demo without Docker

Install Node.js 22.12+ (Node 22 or 24 LTS recommended) and Python 3.12, then in PowerShell from the project folder:

```powershell
npm ci
npm run dev:api
```

Keep this terminal open. This starts Express with embedded PostgreSQL (PGlite) stored in backend/data/pglite. In a second PowerShell terminal in the same project folder:

```powershell
npm run dev:web
```

Open http://localhost:3000. To enable Python analytics, open a third terminal:

```powershell
cd analytics
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn main:app --port 8000
```

Linux/macOS: replace the Python executable with `./.venv/bin/python`. Express uses local defaults when no environment variables are set. No-Docker mode does not run Redis, worker, separate PostgreSQL server, or Caddy. For the full Docker stack use the recommended setup above. A separate PostgreSQL 16.16 server was used for captured integration tests.

## Synthetic demo identities

| Role | Email |
|---|---|
| Customer (Alex) | demo@fincore.test |
| Customer (Riley) | riley@fincore.test |
| Support agent | support@fincore.test |
| Operations analyst | ops@fincore.test |
| Finance administrator | finance@fincore.test |
| Platform administrator | admin@fincore.test |
| Cross-tenant test | other@fincore.test |

Password for all local seeded demo users: **DemoPass123!**. Simulated MFA: **123456**. Demo Alex begins with ₹1,25,000.00 and Riley with ₹7,500.00. Never use these credentials in a real environment.

## Testing

From the root with npm packages installed:

```powershell
npm test
npm run build
cd analytics
python -m pip install -r requirements.txt
python -m pytest -q
cd ..
```

Browser tests require the running API, frontend and Python analytics service. Start them from a fresh synthetic database; for a disposable in-memory API in PowerShell set `$env:DEMO_DB_PATH="memory://"` before starting it.

```powershell
npx playwright install chromium
npm run e2e
```

For server PostgreSQL integration tests use an empty **separate test database**; set TEST_DATABASE_URL before `npm run test -w backend` (never point this to a live DB). CI provisions a fresh PostgreSQL service. Backend tests run both on PGlite SQL and a separate PostgreSQL 16.16 server; the native PostgreSQL API integration run passed, including concurrent transfer checks. The original development run and browser screenshots are in docs/evidence/. A separate learner verification record describes the Windows retest after dependency upgrades. GitHub Actions results are available in the Actions tab; hosted tests are not yet verified.

## Project layout

```
fincore/
├── frontend/           Next.js App Router, CSS, API client, browser tests
├── backend/src/        Express API, schema, transaction service, AI, worker
├── backend/test/       Vitest + Supertest integration and AI regression
├── analytics/         FastAPI, Decimal, risk, ingestion and pytest
├── ai/                Prompt, tool schema, agent state and golden dataset
├── docs/              Architecture, API spec, assessment map, evidence
├── infra/             Caddy, encrypted backup/restore templates
├── .github/workflows/ CI
├── docker-compose.yml
└── .env.example
```

## Documentation & submission

- docs/ASSESSMENTS.md: assessment-by-assessment scope and remaining gaps.
- docs/ARCHITECTURE.md: architecture, data flow and ER Mermaid diagrams.
- docs/openapi.json: machine-readable REST contract. Import in Swagger Editor or API tooling.
- docs/FinCore.postman_collection.json: import into Postman, run Login, inspect stored token.
- docs/SECURITY.md, docs/DEPLOYMENT.md, docs/INCIDENTS.md: operational and security notes.
- docs/DEMO.md: live demonstration sequence.
- docs/evidence/: captured local test output and screenshots.

Repository: [ShradhaRameshP/Fin-core](https://github.com/ShradhaRameshP/Fin-core). The npm workspaces use the lockfile verified by the learner after the dependency upgrades. Keep .env, real database files and local credentials out of version control; use only synthetic data. See [GitHub Actions](https://github.com/ShradhaRameshP/Fin-core/actions) for the current workflow results.

## Verification on Windows (19 December 2026)

The learner reported successful Docker rebuild and all six services running; 16 API/AI tests, 2 frontend tests, 6 Python tests and 3 Playwright tests passed (27 distinct cases). The final npm audit reported zero known npm dependency vulnerabilities and the Next.js 16.5.3 production build succeeded. See [learner verification details](docs/evidence/WINDOWS-VERIFICATION.md). The npm audit is not a complete security assessment.

## Important limitations

Working educational prototype, not production banking software or proof of compliance. Actual third-party payment/email/SMS sandbox accounts are not connected; local signed simulator and persisted notification sink are provided. The native PostgreSQL 16.16 API tests exercised concurrent transfers through the connection pool; this is not a multi-instance production load benchmark. Docker was verified on the learner’s Windows machine. Actual GitHub CI results must be checked in Actions; cloud hosting, TLS, encrypted backup/restore and a real provider are not yet verified. The assistant defaults to deterministic hash retrieval and rule-based output (configurable model adapter is optional); no external model credential supplied. Tool definitions are machine-readable, not an external MCP server. Features and incomplete evidence are tracked in docs/ASSESSMENTS.md.

### API runtime hardening

The API and worker use a multi-stage non-root distroless Node.js runtime without npm or a shell. The CI workflow builds and starts the runtime containers, checks API readiness and worker liveness, then performs a blocking Trivy high/critical image scan. Local Windows results predate this image-only hardening change; see Actions for the new container checks.
