// Requires pg and a disposable local database. Never run against a live database.
const {Pool}=require('pg');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const pool=new Pool({host:'127.0.0.1',port:55493,user:'fytest',database:'postgres',max:12});
const q=(...args)=>pool.query(...args);
(async()=>{
  await q('create table public.transactions (id uuid primary key default gen_random_uuid(),school_id int default 1,txn_date date not null,doc_type text,doc_no int)');
  await q(fs.readFileSync('supabase/migrations/20261213000100_document_numbers.sql','utf8'));
  const add=async(type,date='2026-11-03',num=null,school=1)=>
    (await q('insert into transactions(doc_type,txn_date,doc_no,school_id) values ($1,$2,$3,$4) returning doc_no',[type,date,num,school])).rows[0].doc_no;
  for(const [kind,max] of Object.entries({'บค':4,'บร':3,'บจ':30,'บย':4})){
    await add(kind+'.','2026-10-01',max);
    assert.equal(await add(kind,'2027-09-30'),max+1);
    assert.equal(await add(kind,'2027-10-01'),1);
    assert.equal(await add(kind,'2026-11-01',null,2),1);
  }
  assert.equal(await add(null),null);
  const numbers=await Promise.all(Array.from({length:36},()=>add('บจ')));
  assert.deepEqual(numbers.sort((a,b)=>a-b),Array.from({length:36},(_,i)=>32+i));
  await assert.rejects(add('บจ.','2026-12-01',31),{code:'23505'});
  await assert.rejects(q("update transactions set doc_no=30 where doc_type='บจ' and doc_no=31"),{code:'23505'});
  console.log('PASS: fiscal boundaries, school isolation, carry, 36 concurrent writes, duplicate insert/update');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>pool.end());
