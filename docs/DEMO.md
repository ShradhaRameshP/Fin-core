# Suggested live demonstration (6–8 minutes)

1. Open the web app; show simulation label. Sign in as demo@fincore.test; show the available simulated balance (INR 125,000.00 on a fresh database).
2. Create an additional wallet. Open Beneficiaries to show Riley; transfer INR 125.45 after password and MFA. Show debit, credit (sign in as Riley), balances and CSV statement.
3. Create INR 100 payment intent; settle, then replay. Show wallet credited once. Create another intent and simulate failure; create a third and simulate mismatch.
4. Sign in as operations analyst and show settlement list, audit, ledger net zero and Python risk analytics. Explain a risk flag is not proof of fraud.
5. Sign in as finance administrator, select a posted transfer and reverse with password/MFA. Show new compensating transaction rather than deletion.
6. Customer asks AI about policies/balance, checks sources, tries a prompt asking for another tenant or secrets (refusal). Prepare dispute agent draft; approve once. Retry approval with API if needed. Support agent investigates then resolves the case.
7. Run `npm test` and Python tests. Describe concurrent transfers, invalid signatures, webhook replay, failed settlement, immutable ledger and unbalanced attempt.
8. Show architecture/ER diagrams, Swagger JSON and Postman collection. Distinguish verified local tests from locally verified Docker and unverified live hosting. Explain no actual payment provider or email/SMS is used.

Record your own video with these steps. Use the actual demo URL after deployment.
