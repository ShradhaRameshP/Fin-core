# Architecture

```mermaid
flowchart LR
  Customer[Customer / Staff] --> Web[Next.js + TypeScript]
  Web -->|REST + opaque bearer| API[Express v1]
  API -->|transactional SQL| DB[(PostgreSQL)]
  API -->|tenant-filtered read only| AI[Assistant and checkpointed agent]
  AI --> DB
  AI -. optional .-> Model[OpenAI-compatible model endpoint]
  API -->|authenticated HTTP, bounded timeout| PY[FastAPI risk analytics]
  API -->|signed event handler| Pay[Simulated payment provider]
  DB --> Outbox[Transactional outbox]
  Outbox --> Worker[BullMQ worker]
  Worker --> Redis[(Redis)]
  Worker -->|sandbox notification status| DB
```

Financial authority remains PostgreSQL/Express. Every amount is integer paise in the ledger, Python Decimal for fee/interest computations. pg SQL is chosen instead of an ORM because explicit transactions, row locking and deferred triggers are central. PGlite uses the same PostgreSQL schema in the optional no-Docker demo and tests; it serializes its embedded transactions and is not a substitute for multi-client server PostgreSQL tests. The same integration suite was also executed successfully against a separate PostgreSQL 16.16 server with a connection pool.

## Database ER diagram

```mermaid
erDiagram
 USERS ||--o{ WALLETS : owns
 USERS ||--o{ SESSIONS : authenticates
 USERS ||--o{ BENEFICIARIES : saves
 WALLETS ||--o{ BENEFICIARIES : recipient
 WALLETS ||--o{ LEDGER : records
 TRANSACTIONS ||--|{ LEDGER : exactly_two
 WALLETS ||--o{ TRANSACTIONS : source
 WALLETS ||--o{ TRANSACTIONS : target
 USERS ||--o{ PAYMENTS : initiates
 PAYMENTS ||--o{ WEBHOOK_EVENTS : receives
 PAYMENTS ||--o{ SETTLEMENTS : reconciles
 USERS ||--o{ DISPUTES : raises
 TRANSACTIONS ||--o{ DISPUTES : concerns
 WALLETS ||--o{ HOLDS : reserves
 USERS ||--o{ AUDIT : performs
 USERS ||--o{ AI_RUNS : requests
 USERS ||--o{ AGENT_RUNS : approves
```

## Transfer data flow

```mermaid
sequenceDiagram
  participant C as Customer
  participant W as Next UI
  participant A as Express
  participant D as PostgreSQL
  C->>W: Beneficiary, amount, confirmation
  W->>A: POST /transfers & idempotency key
  A->>A: Session, RBAC, validation, MFA
  A->>D: BEGIN; verify owner and beneficiary
  A->>D: Lock wallets in canonical order
  A->>D: Check prior identical request; available balance
  A->>D: Insert header, debit, credit, audit, outbox
  D->>D: Deferred invariant verifies exactly two matched entries
  A->>D: COMMIT
  A-->>W: Posted reference & request ID
  W-->>C: Updated balances
```

Reversals append an opposite transaction linked by a unique reversal_of. Posted entries and headers cannot be updated/deleted through ordinary DB DML. A concurrent request using the same wallets waits on row locks. A duplicate key on different wallets conflicts at the unique constraint and rolls back. A single clearing wallet is allowed to go negative to represent synthetic issuance; ordinary wallets cannot overspend. Wallet locks rely on all writers following the service path. Database trigger enforces balanced entries but not nonnegative available balances against arbitrary trusted SQL.

Payment terminal states: pending → settled OR failed. A mismatch fails and creates a review flag; later events on terminal payment do not post money. Duplicate event IDs must have the same payload hash. Signed HTTP webhook requires HMAC-SHA256 over exact bytes. Simulator UI directly invokes the same event processor. No bank integration. Sandbox outbox worker stores a sent status, not real delivery.

AI flow: authenticate → validate question → tenant/role-filtered retrieval or own-wallet read → deterministic evidence response → optional configured-model suggestion on policy excerpts only → record metadata & correlation ID. Dispute agent verifies authorized transaction, persists proposal, waits for password/MFA approval, then records a dispute and audit event atomically. Terminal state is idempotent. It has no financial write tool.
