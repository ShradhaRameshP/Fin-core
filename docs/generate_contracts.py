"""Regenerate versioned API docs and Postman examples."""
import json
from pathlib import Path
root=Path(__file__).parent
obj=lambda properties,required=None:{"type":"object","properties":properties,"required":required or list(properties)}
string={"type":"string"}
integer={"type":"integer","minimum":1,"maximum":100000000,"description":"INR minor units (paise)"}
confirmation=obj({"password":string,"otp":{"type":"string","pattern":"^[0-9]{6}$"}})
auth=obj({"email":{"type":"string","format":"email"},"password":string,"otp":string})
ref={"type":"string","maxLength":100}
routes=[
("GET","/health","Liveness",None,False,None,False),
("GET","/ready","Database readiness",None,False,None,False),
("POST","/auth/register","Create simulated customer",obj({**auth["properties"],"name":string}),False,{"name":"New Demo","email":"new@fincore.test","password":"DemoPass123!","otp":"123456"},False),
("POST","/auth/login","Password and simulated MFA",auth,False,{"email":"demo@fincore.test","password":"DemoPass123!","otp":"123456"},False),
("POST","/auth/refresh","Rotate session token",obj({"refresh":string}),False,{"refresh":"{{refresh}}"},False),
("POST","/auth/logout","Revoke session",None,True,None,False),
("GET","/me","Current profile",None,True,None,False),
("GET","/wallets","Own wallets",None,True,None,False),
("POST","/wallets","Create wallet (customer)",obj({"label":string}),True,{"label":"Savings"},False),
("GET","/beneficiaries","Own beneficiaries",None,True,None,False),
("POST","/beneficiaries","Add tenant-local synthetic recipient",obj({"email":string,"nickname":string}),True,{"email":"riley@fincore.test","nickname":"Riley"},False),
("POST","/transfers","Atomic transfer; customer only",obj({"walletId":ref,"beneficiaryId":ref,"amount":integer,"confirmation":confirmation}),True,{"walletId":"wallet-demo","beneficiaryId":"beneficiary-demo","amount":12345,"confirmation":{"password":"DemoPass123!","otp":"123456"}},True),
("GET","/transactions","Own posted transactions",None,True,None,False),
("GET","/statements/{walletId}","Own statement, JSON or CSV",None,True,None,False),
("POST","/payments","Create test payment intent",obj({"walletId":ref,"amount":integer,"confirmation":confirmation}),True,{"walletId":"wallet-demo","amount":10000,"confirmation":{"password":"DemoPass123!","otp":"123456"}},True),
("GET","/payments","Own intents",None,True,None,False),
("POST","/payments/{id}/simulate","Apply simulated provider event",obj({"state":{"type":"string","enum":["settled","failed"]},"mismatch":{"type":"boolean"}},["state"]),True,{"state":"settled","mismatch":False},False),
("POST","/webhooks/payment","Signed simulator webhook; no session required",obj({"eventId":ref,"paymentId":ref,"state":{"type":"string","enum":["settled","failed"]},"actual":integer}),False,{"eventId":"sim-example","paymentId":"{{paymentId}}","state":"settled","actual":10000},False),
("POST","/transactions/{id}/reverse","Finance or administrator; compensating refund/reversal",obj({"confirmation":confirmation,"kind":{"type":"string","enum":["refund","reversal"]}},["confirmation"]),True,{"kind":"reversal","confirmation":{"password":"DemoPass123!","otp":"123456"}},True),
("GET","/disputes","Own or staff-scoped disputes",None,True,None,False),
("POST","/disputes","Raise case",obj({"transactionId":ref,"reason":{"type":"string","minLength":5,"maxLength":500}}),True,{"transactionId":"{{transactionId}}","reason":"Review simulated transaction"},False),
("PATCH","/disputes/{id}","Support/operations/admin state transition",obj({"state":{"type":"string","enum":["investigating","resolved"]}}),True,{"state":"investigating"},False),
("GET","/operations","Tenant-scoped operations, ledger net, audit",None,True,None,False),
("GET","/operations/analytics","Call bounded Python analytics",None,True,None,False),
("POST","/ai/ask","Grounded assistant; 15 requests/minute",obj({"question":{"type":"string","minLength":3,"maxLength":500}}),True,{"question":"How do transfers work?"},False),
("POST","/ai/feedback","Record answer feedback",obj({"runId":ref,"helpful":{"type":"boolean"}}),True,{"runId":"{{runId}}","helpful":True},False),
("POST","/agent/dispute","Prepare dispute requiring approval",obj({"transactionId":ref,"reason":string}),True,{"transactionId":"{{transactionId}}","reason":"Review simulated transaction"},False),
("POST","/agent/{id}/decide","Approve or cancel persisted draft",obj({"approve":{"type":"boolean"},"confirmation":confirmation}),True,{"approve":True,"confirmation":{"password":"DemoPass123!","otp":"123456"}},False)]
paths={}; items=[]
for method,path,summary,body,bearer,example,idempotent in routes:
    full=path if path in ["/health","/ready"] else "/api/v1"+path
    op={"summary":summary,"security":[{"bearerAuth":[]}] if bearer else [],
        "responses":{str(status):{"description":desc,"content":{"application/json":{"schema":{"$ref":"#/components/schemas/Success" if status in [200,201] else "#/components/schemas/Error"}}}} for status,desc in [(200,"Success"),(201,"Created"),(400,"Validation error"),(401,"Unauthenticated or invalid signature"),(403,"Forbidden"),(404,"Not found"),(409,"Conflict or insufficient funds"),(429,"Rate limited"),(503,"Dependency unavailable")]}}
    params=[]
    for name in ["id","walletId"]:
        if "{"+name+"}" in path:params.append({"name":name,"in":"path","required":True,"schema":ref})
    if idempotent:params.append({"name":"Idempotency-Key","in":"header","required":True,"schema":{"type":"string","minLength":8,"maxLength":120},"description":"Reuse key only for identical request"})
    if path=="/webhooks/payment":params.append({"name":"X-Signature","in":"header","required":True,"schema":string,"description":"Hex HMAC-SHA256 over exact raw JSON bytes"})
    if method=="GET" and path in ["/transactions","/operations","/payments","/disputes","/statements/{walletId}"]:
        for name,default in [("limit",30),("offset",0)]:params.append({"name":name,"in":"query","schema":{"type":"integer","minimum":0,"default":default}})
    if path=="/statements/{walletId}":params.append({"name":"format","in":"query","schema":{"type":"string","enum":["csv"]}})
    if params:op["parameters"]=params
    if body:op["requestBody"]={"required":True,"content":{"application/json":{"schema":body,"example":example}}}
    paths.setdefault(full,{})[method.lower()]=op
    url="{{baseUrl}}"+full.replace("{walletId}","wallet-demo").replace("{id}","{{resourceId}}")
    headers=[]
    if bearer:headers.append({"key":"Authorization","value":"Bearer {{token}}"})
    if idempotent:headers.append({"key":"Idempotency-Key","value":"{{$guid}}"})
    if path=="/webhooks/payment":headers.append({"key":"X-Signature","value":"{{signature}}"})
    req={"method":method,"header":headers,"url":url,"description":summary}
    if body:req["body"]={"mode":"raw","raw":json.dumps(example,indent=2),"options":{"raw":{"language":"json"}}}
    item={"name":method+" "+path,"request":req}
    if path=="/auth/login":item["event"]=[{"listen":"test","script":{"type":"text/javascript","exec":["const data = pm.response.json().data;","if(data){pm.collectionVariables.set('token',data.token);pm.collectionVariables.set('refresh',data.refresh);}"]}}]
    if path in ["/transfers","/payments"] and method=="POST":item["event"]=[{"listen":"test","script":{"type":"text/javascript","exec":["const data = pm.response.json().data;","if(data){pm.collectionVariables.set('resourceId',data.id);pm.collectionVariables.set('"+("transactionId" if path=="/transfers" else "paymentId")+"',data.id);}"]}}]
    items.append(item)
spec={"openapi":"3.0.3","info":{"title":"FinCore simulated financial API","version":"1.0.0","description":"Educational sandbox. All amounts are minor units. Bearer session access lasts 30 minutes; refresh is one-time rotation. All mutations use server-side validation."},"servers":[{"url":"http://localhost:4000"}],"paths":paths,"components":{"securitySchemes":{"bearerAuth":{"type":"http","scheme":"bearer","bearerFormat":"opaque"}},"schemas":{"Success":obj({"data":{},"requestId":string}),"Error":obj({"error":obj({"code":string,"message":string}),"requestId":string})}}}
(root/"openapi.json").write_text(json.dumps(spec,indent=2)+"\n")
collection={"info":{"name":"FinCore API sandbox","schema":"https://schema.getpostman.com/json/collection/v2.1.0/collection.json"},"variable":[{"key":"baseUrl","value":"http://localhost:4000"}]+[{"key":k,"value":""} for k in ["token","refresh","resourceId","transactionId","paymentId","runId","signature"]],"item":items}
(root/"FinCore.postman_collection.json").write_text(json.dumps(collection,indent=2)+"\n")
