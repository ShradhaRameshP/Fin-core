import pg from 'pg';
import { Queue,Worker } from 'bullmq';
const db=new pg.Pool({connectionString:process.env.DATABASE_URL});
const connection={host:process.env.REDIS_HOST||'redis',port:6379};
const queue=new Queue('fin-notifications',{connection});
const worker=new Worker('fin-notifications',async job=>{
 // Local sandbox notification sink: idempotent database status; no actual email or SMS.
 const {rows}=await db.query("UPDATE outbox SET state='sent',attempts=attempts+1 WHERE id=$1 AND state<>'sent' RETURNING id,event_type,resource",[job.data.id]);
 if(rows.length)console.log(JSON.stringify({type:'sandbox_notification',id:rows[0].id,resource:rows[0].resource}));
},{connection,concurrency:2});
worker.on('failed',async(job)=>{if(job&&job.attemptsMade>=3)await db.query("UPDATE outbox SET state='failed' WHERE id=$1 AND state<>'sent'",[job.data.id])});
let polling=false;
const timer=setInterval(async()=>{if(polling)return;polling=true;try{
 const {rows}=await db.query("SELECT id FROM outbox WHERE state='pending' ORDER BY created_at LIMIT 50");
 for(const row of rows)await queue.add('send',{id:row.id},{jobId:row.id,attempts:3,backoff:{type:'exponential',delay:1000},removeOnComplete:1000,removeOnFail:1000});
}catch(e){console.error(JSON.stringify({type:'worker_poll_error',code:e.code||'DEPENDENCY'}))}finally{polling=false}},2000);
process.on('SIGTERM',async()=>{clearInterval(timer);await worker.close();await queue.close();await db.end()});
