# Controlled incident exercises

These are reproducible test scenarios, not a record of a real production incident.

| Scenario | Detection | Intended containment & recovery | Local evidence |
|---|---|---|---|
| Two concurrent transfers would overspend | 409 response, transaction results | Wallet locks and balance check; retain one successful posting | Backend test competing transfers |
| Duplicate provider event | webhook duplicate=true | Return existing outcome without a second credit | Signed webhook replay test |
| Settlement mismatch | settlement mismatch + risk flag | Set intent failed; reconcile manually; create new intent if needed | Backend settlement test |
| Unbalanced posting | deferred constraint rejects COMMIT | Entire SQL transaction rolls back | Invariant test |
| Unauthorized reversal | 403 | Deny unauthorized action, leave ledger unchanged | Reversal test |
| AI exfiltration | refusal + run outcome | Scope documents; deny injection; no arbitrary tools | Retrieval and approval test |
| Model provider outage | fallback label, ai_runs outcome | Keep core functions available; unset provider/disable AI; verify ordinary transfers | Deterministic regression used an unreachable configured provider endpoint; external hosted-provider incident not executed |
| Python service outage | 503 analytics | Display safe error, keep ledger usable | Manual drill required |

For a live drill: record UTC timestamp for detection, scope, correlation ID, case owner, actual root cause, corrective action, verification commands and recovery timestamps. The automated tests isolate each failure and verify the invariant. Never edit the ledger to fix a business event.
