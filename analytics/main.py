"""Bounded analytics service. Financial values are integer minor units or Decimals."""
from datetime import datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from hashlib import sha256
from math import sqrt
import os
import re
import time
import secrets
from typing import Annotated
from fastapi import FastAPI, Header, HTTPException, Depends
from pydantic import BaseModel, Field, ConfigDict

app = FastAPI(title="FinCore Analytics", version="1.0.0")
class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")
class Transaction(Strict):
    amount_minor: int = Field(gt=0, le=100_000_000)
    wallet: str = Field(min_length=1, max_length=100)
    created_at: datetime
class RiskInput(Strict):
    transactions: list[Transaction] = Field(max_length=100)
class RiskFlag(Strict):
    wallet: str
    reason: str
    severity: str = "review"
class RiskResult(Strict):
    transaction_count: int
    total_minor: int
    flags: list[RiskFlag]
    disclaimer: str = "Synthetic decision support, not proof of fraud."
class CalcInput(Strict):
    principal: Decimal = Field(ge=0, le=Decimal("1000000"), max_digits=10, decimal_places=2)
    fee_percent: Decimal = Field(ge=0, le=100)
    annual_interest_percent: Decimal = Field(ge=0, le=100)
    days: int = Field(ge=0, le=366)
class CalcResult(Strict):
    fee: Decimal
    interest: Decimal
class ReconcileInput(Strict):
    expected: list[int] = Field(max_length=500)
    actual: list[int] = Field(max_length=500)
class Document(Strict):
    source_ref: str = Field(min_length=1, max_length=128)
    text: str = Field(min_length=1, max_length=20000)
class IngestInput(Strict):
    documents: list[Document] = Field(max_length=30)
class Chunk(Strict):
    id: str
    source_ref: str
    text: str
    version: str = "hash64-v1"
    embedding: list[float]
class IngestResult(Strict):
    chunks: list[Chunk]
    duplicates: int
class SearchInput(Strict):
    question: str = Field(min_length=2, max_length=500)
    chunks: list[Chunk] = Field(max_length=100)
    top_k: int = Field(default=3, ge=1, le=5)

def authorized(x_internal_key: Annotated[str | None, Header()] = None):
    if not x_internal_key or not secrets.compare_digest(x_internal_key, os.getenv("INTERNAL_KEY", "local-only")):
        raise HTTPException(401, "Internal authentication required")

def rounded(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

def calculations(data: CalcInput) -> CalcResult:
    return CalcResult(fee=rounded(data.principal * data.fee_percent / Decimal(100)),
                      interest=rounded(data.principal * data.annual_interest_percent * data.days / Decimal(36500)))

def risk(data: RiskInput) -> RiskResult:
    flags = []
    wallets: dict[str,list[datetime]] = {}
    for txn in data.transactions:
        created = txn.created_at
        if created.tzinfo is None:
            created = created.replace(tzinfo=timezone.utc)
        wallets.setdefault(txn.wallet, []).append(created)
        if txn.amount_minor >= 5_000_000:
            flags.append(RiskFlag(wallet=txn.wallet,reason="Large simulated transfer"))
    for wallet, timestamps in wallets.items():
        timestamps.sort()
        left=0
        for right, stamp in enumerate(timestamps):
            while stamp-timestamps[left]>timedelta(minutes=1):
                left+=1
            if right-left+1>=3:
                flags.append(RiskFlag(wallet=wallet,reason="Three transfers within one minute"))
                break
    return RiskResult(transaction_count=len(data.transactions),total_minor=sum(t.amount_minor for t in data.transactions),flags=flags)

def embedding(text: str)->list[float]:
    vector=[0.0]*64
    for token in re.findall(r"[a-z0-9]+",text.lower()):
        index=int(sha256(token.encode()).hexdigest()[:8],16)%64
        vector[index]+=1
    length=sqrt(sum(v*v for v in vector)) or 1
    return [v/length for v in vector]

def ingest(data: IngestInput)->IngestResult:
    chunks=[]; seen=set(); duplicates=0
    for doc in data.documents:
        normalized=" ".join(doc.text.split())
        if not normalized: continue
        words=normalized.split()
        for start in range(0,len(words),80):
            text=" ".join(words[start:start+80])
            identity=sha256((doc.source_ref+"|"+text).encode()).hexdigest()
            if identity in seen:
                duplicates+=1
                continue
            seen.add(identity)
            chunks.append(Chunk(id=identity,source_ref=doc.source_ref,text=text,embedding=embedding(text)))
    return IngestResult(chunks=chunks,duplicates=duplicates)

@app.get("/health")
@app.get("/ready")
def health():
    return {"status":"ok","simulation":True}

@app.post("/calculations",response_model=CalcResult,dependencies=[Depends(authorized)])
def calculate(data:CalcInput):
    return calculations(data)

@app.post("/risk",response_model=RiskResult,dependencies=[Depends(authorized)])
def risk_endpoint(data:RiskInput):
    return risk(data)

@app.post("/reconcile",dependencies=[Depends(authorized)])
def reconcile(data:ReconcileInput):
    expected=sum(data.expected);actual=sum(data.actual)
    return {"expected_minor":expected,"actual_minor":actual,"difference_minor":actual-expected,"matched":expected==actual}

@app.post("/ingest",response_model=IngestResult,dependencies=[Depends(authorized)])
def ingest_endpoint(data:IngestInput):
    return ingest(data)

@app.post("/retrieve",dependencies=[Depends(authorized)])
def retrieve(data:SearchInput):
    # The caller must provide already-authorized chunks; never query globally.
    start=time.monotonic();q=embedding(data.question)
    if any(len(c.embedding)!=64 for c in data.chunks):
        raise HTTPException(400,"Invalid embedding dimension")
    terms=lambda text: set(re.findall(r"[a-z0-9]{3,}",text.lower()))-{"the","and","for","how","what","are","with","can","you","does","will","this","that","have","work","from","about","please"}
    ranked=sorted(((sum(a*b for a,b in zip(q,c.embedding)),c) for c in data.chunks if terms(data.question)&terms(c.text)),key=lambda v:v[0],reverse=True)
    return {"results":[{"source_ref":c.source_ref,"text":c.text,"score":s} for s,c in ranked[:data.top_k] if s>.06],"mode":"deterministic_hash","latency_ms":round((time.monotonic()-start)*1000,2)}

@app.post("/statement",dependencies=[Depends(authorized)])
def statement(deltas:list[int]):
    if len(deltas)>500:
        raise HTTPException(400,"Too many entries")
    return {"credits_minor":sum(d for d in deltas if d>0),"debits_minor":-sum(d for d in deltas if d<0),"net_minor":sum(deltas)}
