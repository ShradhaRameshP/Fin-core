import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { randomBytes,createHmac,timingSafeEqual } from 'node:crypto';
import { id,hash,passwordHash,passwordMatches } from './db.js';
import { fail,one,audit,balance,owns,post,visibleTransaction } from './domain.js';
import { assist,createAgent,decideAgent } from './ai.js';
const keySchema=z.string().min(8).max(120);
const resource=z.string().min(1).max(100);
const amount=z.number().int().positive().max(100000000);
const confirmation=z.object({password:z.string().min(1).max(128),otp:z.string().length(6)});
const validated=(schema,value)=>{const r=schema.safeParse(value);if(!r.success)fail(400,'VALIDATION_ERROR',r.error.issues.map(x=>x.path.join('.')+': '+x.message).join('; '));return r.data};
const role=(...roles)=>(req,res,next)=>{if(!roles.includes(req.user.role))return next(Object.assign(Error('Access denied'),{status:403,code:'FORBIDDEN'}));next()};
const key=req=>validated(keySchema,req.get('idempotency-key'));
const pagination=req=>{const p=validated(z.object({limit:z.coerce.number().int().min(1).max(100).default(30),offset:z.coerce.number().int().min(0).max(100000).default(0)}),req.query);return [p.limit,p.offset]};
const otp=()=>process.env.DEMO_OTP||'123456';
const webhookSecret=()=>process.env.WEBHOOK_SECRET||'local-simulation-only-change-me';
export const signWebhook=raw=>createHmac('sha256',webhookSecret()).update(raw).digest('hex');
function confirm(req,c){if(c.otp!==otp()||!passwordMatches(c.password,req.user.password_hash))fail(403,'CONFIRMATION_REQUIRED','Incorrect password or simulated MFA code')}
const publicUser=u=>({id:u.id,name:u.name,email:u.email,role:u.role,tenant:u.tenant});
async function newSession(q,u){
 const token=randomBytes(32).toString('hex'),refresh=randomBytes(48).toString('hex');
 await q("INSERT INTO sessions(token_hash,user_id,expiry,refresh_hash,refresh_expiry) VALUES ($1,$2,now()+interval '30 minutes',$3,now()+interval '7 days')",[hash(token),u.id,hash(refresh)]);
 return {token,refresh,user:publicUser(u),expiresIn:1800};
}
export function createApp(db){
 const app=express();app.disable('x-powered-by');
 app.set('json replacer',(_,v)=>typeof v==='bigint'?v.toString():v);
 app.use(helmet(),cors({origin:(process.env.WEB_ORIGINS||'http://localhost:3000,http://127.0.0.1:3000').split(',')}));
 app.use((req,res,next)=>{req.rid=id();res.set('X-Request-Id',req.rid);const start=Date.now();res.on('finish',()=>{if(process.env.NODE_ENV!=='test')console.log(JSON.stringify({requestId:req.rid,method:req.method,path:req.route?.path||req.path,status:res.statusCode,durationMs:Date.now()-start}))});next()});
 app.use(express.json({limit:'32kb',verify:(req,res,b)=>{req.rawBody=b}}));
 app.use(rateLimit({windowMs:60000,limit:180,standardHeaders:true,legacyHeaders:false,handler:(req,res)=>res.status(429).json({error:{code:'RATE_LIMIT',message:'Try again shortly'},requestId:req.rid})}));
 const ok=(res,data,status=200)=>res.status(status).json({data,requestId:res.get('X-Request-Id')});
 app.get('/health',(_,res)=>res.json({status:'ok',simulation:true}));
 app.get('/ready',async(_,res)=>{await db.q('SELECT 1');res.json({status:'ready',database:db.embedded?'embedded PostgreSQL':'PostgreSQL'})});
 app.get('/openapi.json',async(_,res)=>{const {readFile}=await import('node:fs/promises');res.type('json').send(await readFile(new URL('../../docs/openapi.json',import.meta.url),'utf8'))});
 const api=express.Router();app.use('/api/v1',api);
 const loginLimit=rateLimit({windowMs:60000,limit:15,standardHeaders:true,legacyHeaders:false});
 api.post('/auth/register',loginLimit,async(req,res)=>{
  if(process.env.ALLOW_REGISTRATION==='false')fail(403,'REGISTRATION_DISABLED','Registration disabled');
  const b=validated(z.object({name:z.string().trim().min(2).max(80),email:z.string().email().max(150),password:z.string().min(10).max(128),otp:z.string().length(6)}),req.body);
  if(b.otp!==otp())fail(403,'MFA_REQUIRED','Incorrect simulated MFA code');
  const u=await db.tx(async q=>{const email=b.email.toLowerCase();if(await one(q,'SELECT id FROM users WHERE email=$1',[email]))fail(409,'EMAIL_IN_USE','Email already registered');
   const user=await one(q,"INSERT INTO users(id,email,name,password_hash,role) VALUES ($1,$2,$3,$4,'customer') RETURNING *",[id(),email,b.name,passwordHash(b.password)]);
   await q('INSERT INTO wallets(id,owner_id,label) VALUES ($1,$2,$3)',[id(),user.id,'Personal wallet']);await audit(q,user.id,'registered',user.id,req.rid);return newSession(q,user)});
  ok(res,u,201);
 });
 api.post('/auth/login',loginLimit,async(req,res)=>{
  const b=validated(z.object({email:z.string().email().max(150),password:z.string().max(128),otp:z.string().length(6)}),req.body);
  const u=await one(db.q,'SELECT * FROM users WHERE email=$1',[b.email.toLowerCase()]);
  if(!u||!passwordMatches(b.password,u.password_hash)||b.otp!==otp())fail(401,'LOGIN_FAILED','Invalid credentials or simulated MFA code');
  const session=await db.tx(async q=>{await audit(q,u.id,'login',u.id,req.rid);return newSession(q,u)});ok(res,session);
 });
 api.post('/auth/refresh',loginLimit,async(req,res)=>{
  const b=validated(z.object({refresh:z.string().length(96)}),req.body);
  const session=await db.tx(async q=>{const s=await one(q,'SELECT s.token_hash,u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.refresh_hash=$1 AND s.refresh_expiry>now() FOR UPDATE OF s',[hash(b.refresh)]);
   if(!s)fail(401,'INVALID_REFRESH','Sign in again');await q('DELETE FROM sessions WHERE token_hash=$1',[s.token_hash]);return newSession(q,s)});
  ok(res,session);
 });
 // Only this route trusts signed simulator events; it never accepts a client bearer token as a webhook signature.
 async function handleWebhook(data,raw,rid){
  const b=validated(z.object({eventId:resource,paymentId:resource,state:z.enum(['settled','failed']),actual:amount}),data);
  return db.tx(async q=>{
   const p=await one(q,'SELECT * FROM payments WHERE id=$1 FOR UPDATE',[b.paymentId]);if(!p)fail(404,'PAYMENT_NOT_FOUND','Payment not found');
   const digest=hash(raw);const old=await one(q,'SELECT * FROM webhook_events WHERE id=$1',[b.eventId]);
   if(old){if(old.payload_hash!==digest)fail(409,'EVENT_CONFLICT','Event payload differs');return {duplicate:true,outcome:old.outcome}}
   let outcome='ignored_terminal';
   if(p.state==='pending'){
    const mismatch=Number(p.amount)!==b.actual;
    const state=b.state==='failed'||mismatch?'failed':'settled';
    outcome=mismatch?'mismatch':state;
    if(state==='settled')await post(q,{actor:p.owner_id,kind:'payment',source:'clearing',target:p.wallet_id,amount:Number(p.amount),key:'provider:'+p.id,requestId:rid});
    await q('UPDATE payments SET state=$1 WHERE id=$2',[state,p.id]);
    await q('INSERT INTO webhook_events(id,payment_id,payload_hash,outcome) VALUES ($1,$2,$3,$4)',[b.eventId,p.id,digest,outcome]);
    await q('INSERT INTO settlements(id,payment_id,provider_event_id,expected,actual,state) VALUES ($1,$2,$3,$4,$5,$6)',[id(),p.id,b.eventId,p.amount,b.actual,mismatch?'mismatch':state==='settled'?'matched':'failed']);
    if(mismatch)await q("INSERT INTO risk_alerts(id,wallet_id,severity,reason) VALUES ($1,$2,'review','Provider settlement mismatch')",[id(),p.wallet_id]);
    await audit(q,p.owner_id,'payment_'+outcome,p.id,rid);
   }else await q('INSERT INTO webhook_events(id,payment_id,payload_hash,outcome) VALUES ($1,$2,$3,$4)',[b.eventId,p.id,digest,outcome]);
   return {duplicate:false,outcome};
  });
 }
 api.post('/webhooks/payment',async(req,res)=>{
  const sig=req.get('x-signature')||'';if(!/^[a-f0-9]{64}$/.test(sig)||!req.rawBody||!timingSafeEqual(Buffer.from(sig),Buffer.from(signWebhook(req.rawBody))))fail(401,'INVALID_SIGNATURE','Invalid webhook signature');
  ok(res,await handleWebhook(req.body,req.rawBody,req.rid));
 });
 api.use(async(req,res,next)=>{const auth=req.get('authorization')||'';if(!/^Bearer [a-f0-9]{64}$/.test(auth))fail(401,'UNAUTHENTICATED','Sign in required');
  req.tokenHash=hash(auth.slice(7));const u=await one(db.q,'SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expiry>now()',[req.tokenHash]);
  if(!u)fail(401,'SESSION_EXPIRED','Sign in again');req.user=u;next();
 });
 api.post('/auth/logout',async(req,res)=>{await db.q('DELETE FROM sessions WHERE token_hash=$1',[req.tokenHash]);ok(res,{signedOut:true})});
 api.get('/me',(req,res)=>ok(res,publicUser(req.user)));
 api.get('/wallets',async(req,res)=>{
  const rows=(await db.q("SELECT w.id,w.label,w.currency,COALESCE(sum(l.delta),0) AS balance FROM wallets w LEFT JOIN ledger l ON l.wallet_id=w.id WHERE w.owner_id=$1 GROUP BY w.id ORDER BY w.created_at",[req.user.id])).rows;
  ok(res,rows);
 });
 api.post('/wallets',role('customer'),async(req,res)=>{const b=validated(z.object({label:z.string().trim().min(2).max(50)}),req.body);const w=await db.tx(async q=>{const w=await one(q,'INSERT INTO wallets(id,owner_id,label) VALUES ($1,$2,$3) RETURNING *',[id(),req.user.id,b.label]);await audit(q,req.user.id,'wallet_created',w.id,req.rid);return w});ok(res,w,201)});
 api.get('/beneficiaries',role('customer'),async(req,res)=>{ok(res,(await db.q('SELECT b.id,b.nickname,b.wallet_id FROM beneficiaries b WHERE owner_id=$1 ORDER BY nickname',[req.user.id])).rows)});
 api.post('/beneficiaries',role('customer'),async(req,res)=>{
  const b=validated(z.object({email:z.string().email(),nickname:z.string().trim().min(2).max(60)}),req.body);
  const w=await one(db.q,'SELECT w.id FROM wallets w JOIN users u ON u.id=w.owner_id WHERE u.email=$1 AND u.id<>$2 AND u.tenant=$3 ORDER BY w.created_at LIMIT 1',[b.email.toLowerCase(),req.user.id,req.user.tenant]);
  if(!w)fail(404,'BENEFICIARY_NOT_FOUND','Eligible beneficiary not found');
  const existing=await one(db.q,'SELECT * FROM beneficiaries WHERE owner_id=$1 AND wallet_id=$2',[req.user.id,w.id]);if(existing)fail(409,'DUPLICATE_BENEFICIARY','Beneficiary already exists');
  ok(res,await one(db.q,'INSERT INTO beneficiaries(id,owner_id,wallet_id,nickname) VALUES ($1,$2,$3,$4) RETURNING *',[id(),req.user.id,w.id,b.nickname]),201);
 });
 api.post('/transfers',role('customer'),async(req,res)=>{
  const b=validated(z.object({walletId:resource,beneficiaryId:resource,amount,confirmation}),req.body);confirm(req,b.confirmation);
  const tx=await db.tx(async q=>{await owns(q,req.user,b.walletId);
   const beneficiary=await one(q,'SELECT b.* FROM beneficiaries b JOIN wallets w ON w.id=b.wallet_id JOIN users u ON u.id=w.owner_id WHERE b.id=$1 AND b.owner_id=$2 AND u.tenant=$3',[b.beneficiaryId,req.user.id,req.user.tenant]);
   if(!beneficiary)fail(404,'BENEFICIARY_NOT_FOUND','Beneficiary not found');
   return post(q,{actor:req.user.id,kind:'transfer',source:b.walletId,target:beneficiary.wallet_id,amount:b.amount,key:key(req),requestId:req.rid});});
  ok(res,tx,tx.replayed?200:201);
 });
 api.get('/transactions',async(req,res)=>{
  const [limit,offset]=pagination(req);const rows=(await db.q(`SELECT t.id,t.kind,t.source_id,t.target_id,t.amount,t.created_at,t.reversal_of,s.label AS source_label,d.label AS target_label,CASE WHEN d.owner_id=$1 THEN 'credit' ELSE 'debit' END AS direction,'posted' AS state FROM transactions t JOIN wallets s ON s.id=t.source_id JOIN wallets d ON d.id=t.target_id WHERE s.owner_id=$1 OR d.owner_id=$1 ORDER BY t.created_at DESC,t.id LIMIT $2 OFFSET $3`,[req.user.id,limit,offset])).rows;ok(res,rows);
 });
 api.get('/statements/:walletId',async(req,res)=>{await owns(db.q,req.user,req.params.walletId);const [limit,offset]=pagination(req);const rows=(await db.q('SELECT l.transaction_id,t.kind,l.delta,l.created_at FROM ledger l JOIN transactions t ON t.id=l.transaction_id WHERE l.wallet_id=$1 ORDER BY l.created_at DESC,l.id DESC LIMIT $2 OFFSET $3',[req.params.walletId,limit,offset])).rows;
  if(req.query.format==='csv'){res.type('text/csv').set('Content-Disposition','attachment; filename="statement.csv"').send('transaction_id,kind,delta_minor,created_at\n'+rows.map(r=>[r.transaction_id,r.kind,r.delta,new Date(r.created_at).toISOString()].join(',')).join('\n'));return}
  ok(res,{balance:String(await balance(db.q,req.params.walletId)),entries:rows,limit,offset});
 });
 api.post('/payments',role('customer'),async(req,res)=>{
  const b=validated(z.object({walletId:resource,amount,confirmation}),req.body);confirm(req,b.confirmation);const k=key(req);
  const p=await db.tx(async q=>{
   await owns(q,req.user,b.walletId);await q('SELECT id FROM users WHERE id=$1 FOR UPDATE',[req.user.id]);
   const old=await one(q,'SELECT * FROM payments WHERE owner_id=$1 AND idem_key=$2',[req.user.id,k]);if(old){if(old.wallet_id!==b.walletId||Number(old.amount)!==b.amount)fail(409,'IDEMPOTENCY_CONFLICT','Key belongs to another request');return old}
   const p=await one(q,"INSERT INTO payments(id,owner_id,wallet_id,amount,state,provider_ref,idem_key) VALUES ($1,$2,$3,$4,'pending',$5,$6) RETURNING *",[id(),req.user.id,b.walletId,b.amount,'sandbox-'+id(),k]);await audit(q,req.user.id,'payment_intent',p.id,req.rid);return p;
  });ok(res,p,201);
 });
 api.get('/payments',role('customer'),async(req,res)=>{const [l,o]=pagination(req);ok(res,(await db.q('SELECT * FROM payments WHERE owner_id=$1 ORDER BY created_at DESC LIMIT $2 OFFSET $3',[req.user.id,l,o])).rows)});
 api.post('/payments/:id/simulate',role('customer'),async(req,res)=>{
  if(process.env.SIMULATOR_ENABLED==='false')fail(403,'SIMULATOR_DISABLED','Sandbox disabled');
  const b=validated(z.object({state:z.enum(['settled','failed']),mismatch:z.boolean().default(false)}),req.body);
  const p=await one(db.q,'SELECT * FROM payments WHERE id=$1 AND owner_id=$2',[req.params.id,req.user.id]);if(!p)fail(404,'PAYMENT_NOT_FOUND','Payment not found');
  const data={eventId:'sim-'+p.id+'-'+b.state+'-'+b.mismatch,paymentId:p.id,state:b.state,actual:Number(p.amount)+(b.mismatch?1:0)};
  // Run through the same validated event processor. The HTTP webhook route separately verifies HMAC.
  ok(res,await handleWebhook(data,JSON.stringify(data),req.rid));
 });
 api.post('/transactions/:id/reverse',role('finance','admin'),async(req,res)=>{
  const b=validated(z.object({confirmation,kind:z.enum(['refund','reversal']).default('reversal')}),req.body);confirm(req,b.confirmation);
  const result=await db.tx(async q=>{
   const original=await visibleTransaction(q,req.user,req.params.id);
   if(!original||!['transfer','payment'].includes(original.kind))fail(404,'TRANSACTION_NOT_FOUND','Reversible transaction not found');
   return post(q,{actor:req.user.id,kind:b.kind,source:original.target_id,target:original.source_id,amount:Number(original.amount),key:key(req),reversalOf:original.id,requestId:req.rid});
  });ok(res,result,201);
 });
 api.get('/disputes',async(req,res)=>{const [l,o]=pagination(req);ok(res,(await db.q(`SELECT d.* FROM disputes d JOIN users u ON u.id=d.owner_id WHERE (d.owner_id=$1 OR ($2<>'customer' AND u.tenant=$3)) ORDER BY d.created_at DESC LIMIT $4 OFFSET $5`,[req.user.id,req.user.role,req.user.tenant,l,o])).rows)});
 api.post('/disputes',role('customer'),async(req,res)=>{
  const b=validated(z.object({transactionId:resource,reason:z.string().trim().min(5).max(500)}),req.body);
  if(!await visibleTransaction(db.q,req.user,b.transactionId))fail(404,'TRANSACTION_NOT_FOUND','Transaction not found');
  const d=await db.tx(async q=>{const d=await one(q,'INSERT INTO disputes(id,owner_id,transaction_id,reason) VALUES ($1,$2,$3,$4) RETURNING *',[id(),req.user.id,b.transactionId,b.reason]);await audit(q,req.user.id,'dispute_opened',d.id,req.rid);return d});ok(res,d,201);
 });
 api.patch('/disputes/:id',role('support','operations','admin'),async(req,res)=>{
  const b=validated(z.object({state:z.enum(['investigating','resolved'])}),req.body);
  const d=await db.tx(async q=>{const d=await one(q,'SELECT d.* FROM disputes d JOIN users u ON u.id=d.owner_id WHERE d.id=$1 AND u.tenant=$2 FOR UPDATE OF d',[req.params.id,req.user.tenant]);if(!d)fail(404,'NOT_FOUND','Dispute not found');
  if(d.state==='resolved'||(d.state==='open'&&b.state!=='investigating'))fail(409,'INVALID_TRANSITION','Invalid dispute transition');
  await q('UPDATE disputes SET state=$1 WHERE id=$2',[b.state,d.id]);await audit(q,req.user.id,'dispute_'+b.state,d.id,req.rid);return {...d,state:b.state}});ok(res,d);
 });
 api.get('/operations',role('operations','finance','admin'),async(req,res)=>{
  const tenant=req.user.tenant;const [l,o]=pagination(req);
  const settlements=(await db.q('SELECT s.* FROM settlements s JOIN payments p ON p.id=s.payment_id JOIN users u ON u.id=p.owner_id WHERE u.tenant=$1 ORDER BY s.created_at DESC LIMIT $2 OFFSET $3',[tenant,l,o])).rows;
  const risks=(await db.q('SELECT r.* FROM risk_alerts r JOIN wallets w ON w.id=r.wallet_id JOIN users u ON u.id=w.owner_id WHERE u.tenant=$1 ORDER BY r.created_at DESC LIMIT $2 OFFSET $3',[tenant,l,o])).rows;
  const transactions=(await db.q(`SELECT DISTINCT t.id,t.kind,t.amount,t.source_id,t.target_id,t.created_at FROM transactions t JOIN wallets s ON s.id=t.source_id JOIN wallets d ON d.id=t.target_id LEFT JOIN users su ON su.id=s.owner_id LEFT JOIN users du ON du.id=d.owner_id WHERE su.tenant=$1 OR du.tenant=$1 ORDER BY t.created_at DESC LIMIT $2 OFFSET $3`,[tenant,l,o])).rows;
  const invariant=await one(db.q,'SELECT COALESCE(SUM(delta),0) AS net FROM ledger');
  const recent=(await db.q(`SELECT a.action,a.resource,a.request_id,a.created_at FROM audit a JOIN users u ON a.actor_id=u.id WHERE u.tenant=$1 ORDER BY a.created_at DESC LIMIT $2 OFFSET $3`,[tenant,l,o])).rows;
  ok(res,{settlements,risks,transactions,ledgerNet:String(invariant.net),audit:recent});
 });
 api.get('/operations/analytics',role('operations','finance','admin'),async(req,res)=>{
  const rows=(await db.q(`SELECT t.amount,t.created_at,t.source_id FROM transactions t JOIN wallets w ON w.id=t.source_id JOIN users u ON u.id=w.owner_id WHERE u.tenant=$1 AND t.kind='transfer' ORDER BY t.created_at DESC LIMIT 100`,[req.user.tenant])).rows;
  try{const response=await fetch((process.env.ANALYTICS_URL||'http://localhost:8000')+'/risk',{method:'POST',headers:{'Content-Type':'application/json','X-Internal-Key':process.env.INTERNAL_KEY||'local-only'},body:JSON.stringify({transactions:rows.map(t=>({amount_minor:Number(t.amount),wallet:t.source_id,created_at:new Date(t.created_at).toISOString()}))}),signal:AbortSignal.timeout(4000)});if(!response.ok)throw Error('unavailable');ok(res,await response.json())}catch{fail(503,'ANALYTICS_UNAVAILABLE','Analytics service unavailable; ledger remains available')}
 });
 api.post('/ai/ask',rateLimit({windowMs:60000,limit:15}),async(req,res)=>{const b=validated(z.object({question:z.string().trim().min(3).max(500)}),req.body);ok(res,await assist(db,req.user,b.question,req.rid))});
 api.post('/ai/feedback',async(req,res)=>{const b=validated(z.object({runId:resource,helpful:z.boolean()}),req.body);const r=await one(db.q,'SELECT id FROM ai_runs WHERE id=$1 AND user_id=$2',[b.runId,req.user.id]);if(!r)fail(404,'NOT_FOUND','Response not found');await audit(db.q,req.user.id,b.helpful?'ai_helpful':'ai_unhelpful',r.id,req.rid);ok(res,{saved:true})});
 api.post('/agent/dispute',role('customer'),async(req,res)=>{const b=validated(z.object({transactionId:resource,reason:z.string().trim().min(5).max(500)}),req.body);ok(res,await createAgent(db,req.user,b.transactionId,b.reason,req.rid),201)});
 api.post('/agent/:id/decide',role('customer'),async(req,res)=>{const b=validated(z.object({approve:z.boolean(),confirmation}),req.body);confirm(req,b.confirmation);ok(res,await decideAgent(db,req.user,req.params.id,b.approve,req.rid))});
 app.use((req,res)=>res.status(404).json({error:{code:'NOT_FOUND',message:'Endpoint not found'},requestId:req.rid}));
 app.use((e,req,res,next)=>{if(res.headersSent)return next(e);const status=e.status&&Number.isInteger(e.status)?e.status:e.code==='23505'?409:500;const code=e.status?e.code||'REQUEST_ERROR':e.code==='23505'?'CONFLICT':'INTERNAL_ERROR';if(status>=500)console.error(JSON.stringify({requestId:req.rid,code,errorType:e.constructor.name,dbCode:e.code}));res.status(status).json({error:{code,message:status>=500?'Service temporarily unavailable':e.code==='23505'?'Duplicate request or record':e.message},requestId:req.rid})});
 return app;
}
