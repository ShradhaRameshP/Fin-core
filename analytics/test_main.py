from fastapi.testclient import TestClient
from main import app, calculations, CalcInput, embedding
from decimal import Decimal
from datetime import datetime, timezone
client=TestClient(app)
header={"X-Internal-Key":"local-only"}
def test_decimal_rounding():
    r=calculations(CalcInput(principal="1.00",fee_percent="0.5",annual_interest_percent="0",days=0))
    assert r.fee==Decimal("0.01") and r.interest==Decimal("0.00")
def test_boundary_validation():
    r=client.post("/calculations",headers=header,json={"principal":"-0.01","fee_percent":"1","annual_interest_percent":"3","days":366})
    assert r.status_code==422
def test_auth_and_health():
    assert client.get("/health").status_code==200
    assert client.post("/risk",json={"transactions":[]}).status_code==401
def test_risk_velocity():
    now=datetime.now(timezone.utc).isoformat()
    t={"amount_minor":5000000,"wallet":"demo","created_at":now}
    response=client.post("/risk",headers=header,json={"transactions":[t,t,t]})
    assert response.status_code==200
    assert any("one minute" in x["reason"] for x in response.json()["flags"])
def test_reconcile_and_statement():
    assert client.post("/reconcile",headers=header,json={"expected":[100],"actual":[99]}).json()["difference_minor"]==-1
    assert client.post("/statement",headers=header,json=[100,-100]).json()["net_minor"]==0
def test_ingestion_and_retrieval():
    d={"source_ref":"policy:transfer","text":"Ledger transfers use equal debit and credit entries."}
    r=client.post("/ingest",headers=header,json={"documents":[d,d]}).json()
    assert len(r["chunks"])==1 and r["duplicates"]==1
    found=client.post("/retrieve",headers=header,json={"question":"ledger transfers","chunks":r["chunks"]}).json()
    assert found["results"][0]["source_ref"]=="policy:transfer"
    assert embedding("ledger")==embedding("Ledger")
