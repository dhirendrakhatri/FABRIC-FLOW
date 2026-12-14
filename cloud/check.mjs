import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import app from './generated.mjs';
function localDb(){
 const sql=new DatabaseSync(':memory:');
 sql.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
  return {
    prepare(query) {
      const stmt = sql.prepare(query);
      const statement = args => ({
        bind: (...values) => statement(values),
        first: async () => stmt.get(...args) ?? null,
        all: async () => ({results:stmt.all(...args)}),
        run: async () => ({meta:{changes:stmt.run(...args).changes}}),
        execute: () => /^\s*SELECT\b/i.test(query) ? {results:stmt.all(...args)} : {meta:{changes:stmt.run(...args).changes}}
      });
      return statement([]);
    },
    async batch(statements) {
      sql.exec("BEGIN");
      try {
        const results=statements.map(statement=>statement.execute());
        sql.exec("COMMIT");return results;
      } catch(error) {sql.exec("ROLLBACK");throw error;}
    }
  };
}
const DB=localDb();
const origin='https://example.test';
let cookie='';
async function call(path,data,status=200){
 const res=await app.fetch(new Request(origin+path,{headers:{origin,cookie,'content-type':'application/json'},method:data?'POST':'GET',body:JSON.stringify(data)}),{DB});
 if(res.status!==status)throw Error(path+' '+res.status+' '+(await res.text()).slice(0,150));
 if(res.headers.has('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];
 if(path.startsWith('/statement'))return assert.ok((await res.arrayBuffer()).byteLength>1000);
 return res.json()
}
const hash=s=>crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)).then(x=>Buffer.from(x).toString('hex'));
await DB.prepare('INSERT INTO auth VALUES(?,?,NULL,?)').bind('owner@example.test',await hash('code'),Date.now()+90000).run();
await call('/api/state',undefined,401);
const login={username:'owner@example.test',password:await hash('testing')};
await call('/api/sign-in',login,401);
await call('/api/sign-in',{...login,activation:'code'});
await call('/api/worker',{name:'Sample'});
await call('/api/account',{fabric:'Cotton',worker_id:1,allowance:'0'});
let entry={account_id:1,day:'2026-12-14',fold:'100',metres:'1000',challan:'123',direction:'out',shrinkage_mode:'fixed'};
await call('/api/entry',entry);
await call('/api/entry',{...entry,direction:'in',metres:'475',fabric_process:'DYED',shortage_pct:'5'});
let state=await call('/api/state');assert.equal(Number(state.accounts[0].pending),500);
const payload=await call('/backup'),preview=await call('/api/restore-preview',{payload});
await call('/api/restore',{payload,revision:preview.revision});
assert.deepEqual((await call('/backup')).entries,payload.entries);
await call('/statement.xlsx?worker=1');
await call('/api/staff',{username:'staff',label:'Staff',active:true,password:await hash('staffpw')});
await call('/api/sign-out',{});
await call('/api/sign-in',{username:'staff',password:await hash('staffpw')});
await call('/backup',undefined,403);
console.log('PASS');

