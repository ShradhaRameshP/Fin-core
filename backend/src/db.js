import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';
import { readFile } from 'node:fs/promises';
import { randomBytes, scryptSync, timingSafeEqual, createHash, randomUUID } from 'node:crypto';
export const id=()=>randomUUID();
export const hash=v=>createHash('sha256').update(v).digest('hex');
export const passwordHash=p=>{const s=randomBytes(16).toString('hex'); return s+':'+scryptSync(p,s,64).toString('hex')};
export function passwordMatches(p,h){try{const [s,x]=h.split(':');return timingSafeEqual(Buffer.from(x,'hex'),scryptSync(p,s,64))}catch{return false}}
export function embedding(text){const v=Array(64).fill(0);for(const word of text.toLowerCase().match(/[a-z0-9]+/g)||[])v[parseInt(hash(word).slice(0,8),16)%64]++;const n=Math.hypot(...v)||1;return v.map(x=>x/n)}
export async function createDatabase({url=process.env.DATABASE_URL,path=process.env.DEMO_DB_PATH||'memory://',seed=true}={}){
 const embedded=!url;
 const connection=embedded?new PGlite(path):new pg.Pool({connectionString:url,max:12});
 if(embedded)await connection.waitReady;
 const q=(sql,params=[])=>connection.query(sql,params);
 const schema=await readFile(new URL('./schema.sql',import.meta.url),'utf8');
 if(embedded)await connection.exec(schema);else await connection.query(schema);
 const tx=async fn=>{
  if(embedded)return connection.transaction(async c=>fn((sql,p=[])=>c.query(sql,p)));
  const c=await connection.connect();try{await c.query('BEGIN');const r=await fn((sql,p=[])=>c.query(sql,p));await c.query('COMMIT');return r}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
 };
 if(seed)await seedDemo(q,tx);
 return {q,tx,embedded,close:()=>embedded?connection.close():connection.end()};
}
async function seedDemo(q,tx){
 const existing=await q("SELECT id FROM users WHERE id='customer-demo'");if(existing.rows.length)return;
 await tx(async q=>{
 const demo=process.env.DEMO_PASSWORD||'DemoPass123!';
 for(const [uid,email,name,role,tenant] of [
 ['customer-demo','demo@fincore.test','Alex Morgan','customer','demo'],
 ['customer-riley','riley@fincore.test','Riley Chen','customer','demo'],
 ['customer-other','other@fincore.test','Other Tenant','customer','other'],
 ['operations-demo','ops@fincore.test','Jordan Lee','operations','demo'],
 ['support-demo','support@fincore.test','Casey Stone','support','demo'],
 ['finance-demo','finance@fincore.test','Sam Taylor','finance','demo'],
 ['admin-demo','admin@fincore.test','Admin Demo','admin','demo']]){
 await q('INSERT INTO users(id,email,name,password_hash,role,tenant) VALUES ($1,$2,$3,$4,$5,$6)',[uid,email,name,passwordHash(demo),role,tenant]);
 }
 await q("INSERT INTO wallets(id,owner_id,label) VALUES ('clearing',NULL,'Provider clearing'),('wallet-demo','customer-demo','Personal wallet'),('wallet-riley','customer-riley','Riley wallet'),('wallet-other','customer-other','Other wallet')");
 for(const [wid,amount] of [['wallet-demo',12500000],['wallet-riley',750000],['wallet-other',50000]]){
 const tid=id();await q("INSERT INTO transactions(id,actor_id,kind,source_id,target_id,amount,idem_key,request_hash) VALUES ($1,'admin-demo','opening','clearing',$2,$3,$4,$4)",[tid,wid,amount,'seed-'+wid]);
 await q('INSERT INTO ledger(transaction_id,wallet_id,delta) VALUES ($1,$2,$3),($1,$4,$5)',[tid,'clearing',-amount,wid,amount]);
 }
 await q("INSERT INTO beneficiaries(id,owner_id,wallet_id,nickname) VALUES ('beneficiary-demo','customer-demo','wallet-riley','Riley Chen')");
 const docs=[['transfers','Transfers use two immutable entries. A completed transfer reduces the source wallet and increases the destination by the same amount. Duplicate keys return the same transaction.','all','demo'],['disputes','Dispute a completed transaction using its reference and a reason. Support can investigate and resolve; raising a dispute does not move money.','all','demo'],['payments','Payment intents are simulated. Payment webhooks use signed events. A failed settlement makes no ledger entry.','all','demo'],['ops','Operations analysts may review reconciliation mismatches and risk alerts. Risk indicators are decision support only.','operations','demo'],['other','Private synthetic tenant record.','all','other']];
 for(const [doc,body,role,tenant] of docs)await q('INSERT INTO documents(id,tenant,role_scope,body,source_ref,version,embedding) VALUES ($1,$2,$3,$4,$5,$6,$7)',[doc,tenant,role,body,'policy:'+doc,'1',embedding(body)]);
 });
}
