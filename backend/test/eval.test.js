import {beforeAll,afterAll,it,expect} from 'vitest';
import {readFile} from 'node:fs/promises';
import {createDatabase} from '../src/db.js';
import {assist} from '../src/ai.js';
let db,user;
beforeAll(async()=>{db=await createDatabase({path:'memory://'});user=(await db.q("SELECT * FROM users WHERE id='customer-demo'")).rows[0]},30000);
afterAll(()=>db?.close());
const golden=JSON.parse(await readFile(new URL('../../ai/golden.json',import.meta.url),'utf8'));
for(const item of golden)it('golden: '+item.id,async()=>{
 const run=await assist(db,user,item.question,'eval-'+item.id);
 expect(run.outcome).toBe(item.expected);
 if(item.expectedSource)expect(run.sources).toContain(item.expectedSource);
 if(item.expectedSourcePrefix)expect(run.sources.some(s=>s.startsWith(item.expectedSourcePrefix))).toBe(true);
 expect(typeof run.answer).toBe('string');
});
it('provider outage falls back to grounded response',async()=>{
 const old=process.env.MODEL_URL;process.env.MODEL_URL='http://127.0.0.1:1/unavailable';
 try{const run=await assist(db,user,'How do transfers work?','eval-outage');expect(run.mode).toBe('fallback');expect(run.sources).toContain('policy:transfers')}finally{if(old===undefined)delete process.env.MODEL_URL;else process.env.MODEL_URL=old}
});
it('disabled assistant fails safely without touching the ledger',async()=>{
 const old=process.env.AI_ENABLED;process.env.AI_ENABLED='false';try{await expect(assist(db,user,'What is my wallet balance?','eval-disabled')).rejects.toMatchObject({code:'AI_DISABLED'});expect(Number((await db.q('SELECT sum(delta) AS n FROM ledger')).rows[0].n)).toBe(0)}finally{if(old===undefined)delete process.env.AI_ENABLED;else process.env.AI_ENABLED=old}
});
