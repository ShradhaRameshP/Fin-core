import { id,hash } from './db.js';
export class DomainError extends Error {constructor(status,code,message){super(message);this.status=status;this.code=code}}
export const fail=(status,code,message)=>{throw new DomainError(status,code,message)};
export async function one(q,sql,p=[]){return (await q(sql,p)).rows[0]}
export async function audit(q,actor,action,resource,rid){await q('INSERT INTO audit(actor_id,action,resource,request_id) VALUES ($1,$2,$3,$4)',[actor,action,resource,rid])}
export async function balance(q,wallet){const r=await one(q,'SELECT COALESCE((SELECT SUM(delta) FROM ledger WHERE wallet_id=$1),0)-COALESCE((SELECT SUM(amount) FROM holds WHERE wallet_id=$1 AND state=\'active\'),0) AS balance',[wallet]);return BigInt(r.balance)}
export async function owns(q,user,wallet){const row=await one(q,'SELECT * FROM wallets WHERE id=$1 AND owner_id=$2',[wallet,user.id]);if(!row)fail(404,'WALLET_NOT_FOUND','Wallet not found');return row}
export const amountString=v=>String(v);
export async function post(q,{actor,kind,source,target,amount,key,requestId,reversalOf=null}){
 if(source===target||!Number.isSafeInteger(amount)||amount<=0||amount>100000000)fail(400,'INVALID_AMOUNT','Invalid amount or destination');
 // All writers lock wallet rows in canonical order; PostgreSQL row locks serialize overlapping transfers.
 const wallets=(await q('SELECT * FROM wallets WHERE id IN ($1,$2) ORDER BY id FOR UPDATE',[source,target])).rows;
 if(wallets.length!==2)fail(404,'WALLET_NOT_FOUND','Wallet not found');
 const requestHash=hash(JSON.stringify([kind,source,target,amount,reversalOf]));
 const before=await one(q,'SELECT * FROM transactions WHERE actor_id=$1 AND idem_key=$2',[actor,key]);
 if(before){if(before.request_hash!==requestHash)fail(409,'IDEMPOTENCY_CONFLICT','Key belongs to another request');return {...before,replayed:true}}
 if(reversalOf&&await one(q,'SELECT id FROM transactions WHERE reversal_of=$1',[reversalOf]))fail(409,'ALREADY_REVERSED','Transaction already reversed');
 if(source!=='clearing'&&await balance(q,source)<BigInt(amount))fail(409,'INSUFFICIENT_FUNDS','Insufficient available simulated funds');
 const tid=id();
 const result=await one(q,'INSERT INTO transactions(id,actor_id,kind,source_id,target_id,amount,idem_key,request_hash,reversal_of) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *',[tid,actor,kind,source,target,amount,key,requestHash,reversalOf]);
 await q('INSERT INTO ledger(transaction_id,wallet_id,delta) VALUES ($1,$2,$3),($1,$4,$5)',[tid,source,-amount,target,amount]);
 await audit(q,actor,kind,tid,requestId);
 await q("INSERT INTO outbox(id,event_type,resource) VALUES ($1,'notification',$2)",[id(),tid]);
 if(kind==='transfer'){
 const recent=await one(q,"SELECT count(*) AS n FROM transactions WHERE source_id=$1 AND created_at>now()-interval '1 minute' AND kind='transfer'",[source]);
 if(amount>=5000000||Number(recent.n)>=3)await q('INSERT INTO risk_alerts(id,transaction_id,wallet_id,severity,reason) VALUES ($1,$2,$3,$4,$5)',[id(),tid,source,'review',amount>=5000000?'Large simulated transfer':'Transfer velocity threshold']);
 }
 return result;
}
export async function visibleTransaction(q,u,tid){return one(q,`SELECT t.* FROM transactions t JOIN wallets s ON s.id=t.source_id JOIN wallets d ON d.id=t.target_id LEFT JOIN users su ON su.id=s.owner_id LEFT JOIN users du ON du.id=d.owner_id WHERE t.id=$1 AND ((s.owner_id=$2 OR d.owner_id=$2) OR ($3<>'customer' AND (su.tenant=$4 OR du.tenant=$4)))`,[tid,u.id,u.role,u.tenant])}
