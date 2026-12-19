CREATE TABLE IF NOT EXISTS users (
 id text PRIMARY KEY, email text UNIQUE NOT NULL, name text NOT NULL,
 password_hash text NOT NULL, role text NOT NULL CHECK(role IN ('customer','support','operations','finance','admin')),
 tenant text NOT NULL DEFAULT 'demo', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS wallets (
 id text PRIMARY KEY, owner_id text REFERENCES users(id), label text NOT NULL, currency text NOT NULL DEFAULT 'INR' CHECK(currency='INR'),
 created_at timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS transactions (
 id text PRIMARY KEY, actor_id text REFERENCES users(id), kind text NOT NULL CHECK(kind IN ('opening','transfer','payment','reversal','refund')),
 source_id text NOT NULL REFERENCES wallets(id), target_id text NOT NULL REFERENCES wallets(id), amount bigint NOT NULL CHECK(amount>0),
 idem_key text NOT NULL, request_hash text NOT NULL, reversal_of text UNIQUE REFERENCES transactions(id),
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(actor_id,idem_key), CHECK(source_id<>target_id)
);
CREATE TABLE IF NOT EXISTS ledger (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, transaction_id text NOT NULL REFERENCES transactions(id),
 wallet_id text NOT NULL REFERENCES wallets(id), delta bigint NOT NULL CHECK(delta<>0), created_at timestamptz DEFAULT now(),
 UNIQUE(transaction_id,wallet_id)
);
CREATE INDEX IF NOT EXISTS ledger_wallet ON ledger(wallet_id,created_at DESC);
CREATE INDEX IF NOT EXISTS tx_actor ON transactions(actor_id,created_at DESC);
CREATE OR REPLACE FUNCTION reject_ledger_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'posted financial records are immutable'; END $$;
DROP TRIGGER IF EXISTS ledger_immutable ON ledger;
CREATE TRIGGER ledger_immutable BEFORE UPDATE OR DELETE ON ledger FOR EACH ROW EXECUTE FUNCTION reject_ledger_mutation();
DROP TRIGGER IF EXISTS tx_immutable ON transactions;
CREATE TRIGGER tx_immutable BEFORE UPDATE OR DELETE ON transactions FOR EACH ROW EXECUTE FUNCTION reject_ledger_mutation();
CREATE OR REPLACE FUNCTION enforce_pair() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE tid text; n integer; matched integer;
BEGIN
 IF TG_TABLE_NAME='transactions' THEN tid=NEW.id; ELSE tid=NEW.transaction_id; END IF;
 SELECT count(*),count(*) FILTER (WHERE (l.wallet_id=t.source_id AND l.delta=-t.amount) OR (l.wallet_id=t.target_id AND l.delta=t.amount)) INTO n,matched
 FROM ledger l JOIN transactions t ON t.id=l.transaction_id WHERE t.id=tid;
 IF n<>2 OR matched<>2 THEN RAISE EXCEPTION 'unbalanced ledger transaction'; END IF;
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS tx_pair ON transactions;
CREATE CONSTRAINT TRIGGER tx_pair AFTER INSERT ON transactions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION enforce_pair();
DROP TRIGGER IF EXISTS ledger_pair ON ledger;
CREATE CONSTRAINT TRIGGER ledger_pair AFTER INSERT ON ledger DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION enforce_pair();

CREATE TABLE IF NOT EXISTS beneficiaries (
 id text PRIMARY KEY, owner_id text NOT NULL REFERENCES users(id), wallet_id text NOT NULL REFERENCES wallets(id),
 nickname text NOT NULL, UNIQUE(owner_id,wallet_id)
);
CREATE TABLE IF NOT EXISTS sessions (
 token_hash text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id), expiry timestamptz NOT NULL,
 refresh_hash text UNIQUE NOT NULL, refresh_expiry timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS payments (
 id text PRIMARY KEY, owner_id text NOT NULL REFERENCES users(id), wallet_id text NOT NULL REFERENCES wallets(id),
 amount bigint NOT NULL CHECK(amount>0), state text NOT NULL CHECK(state IN ('pending','settled','failed')),
 provider_ref text UNIQUE NOT NULL, idem_key text NOT NULL, UNIQUE(owner_id,idem_key), created_at timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS webhook_events (
 id text PRIMARY KEY, payment_id text NOT NULL REFERENCES payments(id), payload_hash text NOT NULL, outcome text NOT NULL, created_at timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS settlements (
 id text PRIMARY KEY, payment_id text NOT NULL REFERENCES payments(id), provider_event_id text UNIQUE REFERENCES webhook_events(id),
 expected bigint NOT NULL, actual bigint NOT NULL, state text NOT NULL CHECK(state IN ('matched','mismatch','failed')), created_at timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS holds (
 id text PRIMARY KEY, wallet_id text NOT NULL REFERENCES wallets(id), amount bigint CHECK(amount>0), state text CHECK(state IN ('active','released')), created_at timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS disputes (
 id text PRIMARY KEY, owner_id text NOT NULL REFERENCES users(id), transaction_id text NOT NULL REFERENCES transactions(id),
 reason text NOT NULL, state text NOT NULL DEFAULT 'open' CHECK(state IN ('open','investigating','resolved')), created_at timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor_id text REFERENCES users(id), action text NOT NULL,
 resource text NOT NULL, request_id text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS risk_alerts (
 id text PRIMARY KEY, transaction_id text REFERENCES transactions(id), wallet_id text REFERENCES wallets(id),
 severity text NOT NULL, reason text NOT NULL, state text NOT NULL DEFAULT 'open', created_at timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS outbox (
 id text PRIMARY KEY, event_type text NOT NULL, resource text NOT NULL, state text NOT NULL DEFAULT 'pending',
 attempts integer NOT NULL DEFAULT 0, created_at timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS documents (
 id text PRIMARY KEY, tenant text NOT NULL, role_scope text NOT NULL, body text NOT NULL,
 source_ref text NOT NULL, version text NOT NULL, active boolean NOT NULL DEFAULT true, expires_at timestamptz,
 embedding double precision[] NOT NULL
);
CREATE TABLE IF NOT EXISTS ai_runs (
 id text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id), request_id text NOT NULL, prompt_version text NOT NULL,
 mode text NOT NULL, latency_ms integer NOT NULL, outcome text NOT NULL, created_at timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS agent_runs (
 id text PRIMARY KEY, owner_id text NOT NULL REFERENCES users(id), transaction_id text NOT NULL REFERENCES transactions(id),
 reason text NOT NULL, state text CHECK(state IN ('awaiting_approval','completed','cancelled')), result_id text, created_at timestamptz DEFAULT now()
);
