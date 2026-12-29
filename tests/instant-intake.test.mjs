import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { createHandler, ownerUpdate } from '../worker/index.mjs'
import { makeQueueClient, queueTelegram } from '../scripts/intake/queue.mjs'
import { quota, BATCH_SUBJECT, runBatch } from '../scripts/intake/batch.ts'
import { hasLiveJob, shareMessage, createPublicationNotifier } from '../scripts/intake/publish.ts'
import { jobMarker } from '../src/lib/job-marker.ts'

const outside = Date.parse('2026-12-29T10:29:00+05:30')
test('manual test override bypasses only schedule, never build caps', () => {
  assert.equal(quota(outside, []), 'outside-publication-hours')
  assert.equal(quota(outside, [], true), null)
  assert.equal(quota(outside, [{time: outside, subject: BATCH_SUBJECT}], true), 'hourly-build-limit')
  const history = Array.from({length: 14}, () => ({time: outside-3600000, subject: BATCH_SUBJECT}))
  assert.equal(quota(outside, history, true), 'daily-build-limit')
  assert.equal(quota(outside, Array.from({length:434}, () => ({time: outside-86400000, subject:BATCH_SUBJECT})), true), 'monthly-build-limit')
})
const job = {
  id:'fixture', slug:'fixture', role:'Developer', company:'Example', locations:['Hyderabad'],
  experienceLevels:['Fresher'], experienceMin:0, experienceMax:1, employmentType:'Full-time',
  eligibleBatches:[2025], qualifications:['B.Tech'], requiredSkills:['Python'], deadline:null,
  summary:'Develop and test software.', applyUrl:'https://employer.example/apply',
}
const link = 'https://example.pages.dev/jobs/fixture/'
const html = marker => new Response('<html><head><meta name="harshith-job-fingerprint" content="'+marker+'"></head><body>Job</body></html>', {headers:{'content-type':'text/html'}})
test('only matching production job fingerprint is accepted; HTTP 200 fallback is not enough', async () => {
  assert.equal(await hasLiveJob(link, job, async () => html(jobMarker(job))), true)
  assert.equal(await hasLiveJob(link, job, async () => html('old-build')), false)
  assert.equal(await hasLiveJob(link, job, async () => new Response('404',{status:404})), false)
  assert.equal(await hasLiveJob(link, job, async () => new Response('x'.repeat(1024*1024+1),{headers:{'content-type':'text/html'}})), false)
  const summary = shareMessage(job, link)
  for (const value of ['Example','Developer','Fresher','B.Tech','Python','Develop and test software.',link]) assert.ok(summary.includes(value))
  assert.ok(!summary.includes(job.applyUrl))
})
test('publication notifier waits for matching deployment and never claims success on timeout', async () => {
  let time=0, checks=0
  const sent=[]
  const telegram={send:async text=>sent.push(text)}
  await createPublicationNotifier(telegram, async()=>++checks===2,()=>time,async ms=>{time+=ms})(job,link)
  assert.equal(sent.length,2)
  assert.match(sent[1],/published successfully/)
  assert.match(sent[1],/Apply here:/)
  sent.length=0; time=0
  await createPublicationNotifier(telegram, async()=>false,()=>time,async ms=>{time+=ms})(job,link)
  assert.match(sent.at(-1),/not confirmed/)
  assert.ok(sent.every(s=>!s.includes(link)))
})
function database() {
  const db=new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('../worker/migrations/0001_inbox.sql',import.meta.url),'utf8'))
  const prepare = sql => ({
    bind(...args) {
      return {
        run:async()=>({meta:{changes:Number(db.prepare(sql).run(...args).changes)}}),
        first:async()=>db.prepare(sql).get(...args),
        all:async()=>({results:db.prepare(sql).all(...args)}),
      }
    },
  })
  return {prepare,batch:async stmts=>{for(const stmt of stmts)await stmt.run()},db}
}
const queueSecret='q'.repeat(43)
const webhookSecret='w'.repeat(43)
const update = (id,owner=42) => ({update_id:id,message:{message_id:id,date:1,chat:{id:owner,type:'private'},from:{id:owner},text:'https://example.com/job',unneeded:'private metadata'}})
function fixture() {
  const DB=database(),calls=[],tasks=[]
  const env={DB,TELEGRAM_OWNER_ID:'42',TELEGRAM_WEBHOOK_SECRET:webhookSecret,JOB_QUEUE_SECRET:queueSecret,TELEGRAM_BOT_TOKEN:'test-token',TEST_DISPATCH_ENABLED:'true',GITHUB_DISPATCH_TOKEN:'test-only'}
  const handler=createHandler(async (url,init)=>{calls.push({url,body:JSON.parse(init.body)});return new Response(JSON.stringify({ok:true}))},()=>outside)
  const request=async(path,body,headers={})=>handler(new Request('https://example.workers.dev'+path,{method:'POST',headers,body:JSON.stringify(body)}),env,{waitUntil:p=>tasks.push(p)})
  const hook=u=>request('/telegram',u,{'x-telegram-bot-api-secret-token':webhookSecret})
  const api=(path,body)=>request(path,body,{authorization:'Bearer '+queueSecret})
  return {DB,calls,tasks,hook,api,request,env}
}
test('webhook authenticates, filters non-owner, persists before receipt, deduplicates and rate limits dispatch',async()=>{
  const f=fixture()
  assert.equal((await f.request('/telegram',update(1))).status,401)
  assert.equal((await f.hook(update(1,7))).status,200)
  assert.equal(f.calls.length,0)
  assert.equal((await f.hook(update(5))).status,200)
  assert.equal((await f.hook(update(5))).status,200)
  assert.equal((await f.hook(update(3))).status,200)
  await Promise.all(f.tasks)
  assert.equal(f.calls.filter(c=>c.url.includes('sendMessage')).length,2)
  assert.equal(f.calls.filter(c=>c.url.includes('dispatches')).length,1)
  assert.equal((await f.request('/inbox/read',{limit:20})).status,401)
  const read=await (await f.api('/inbox/read',{limit:20})).json()
  assert.deepEqual(read.updates.map(u=>u.update_id),[3,5])
  assert.ok(!JSON.stringify(read).includes('unneeded'))
  assert.equal((await f.api('/inbox/ack',{ids:[5]})).status,200)
  await f.hook(update(5))
  assert.deepEqual((await (await f.api('/inbox/read',{limit:20})).json()).updates.map(u=>u.update_id),[3])
  assert.equal(f.DB.db.prepare('SELECT payload FROM inbox WHERE id=5').get().payload,null)
  assert.equal(ownerUpdate({...update(9),message:{...update(9).message,chat:{id:42,type:'group'}}},'42'),null)
})
test('exact queue acknowledgements happen only after successful batch flush', async () => {
  const events=[]
  const telegram={updates:async()=>[update(3),update(5)],acknowledge:async ids=>events.push(ids)}
  await assert.rejects(runBatch(telegram,async()=>{},async()=>{throw Error('failed')}))
  assert.deepEqual(events,[])
  await runBatch(telegram,async()=>{},async()=>events.push('flush'))
  assert.deepEqual(events,['flush',[3,5]])
  assert.throws(()=>makeQueueClient('https://example.com/',queueSecret),/invalid-queue/)
  assert.throws(()=>makeQueueClient('https://example.workers.dev/',''),/invalid-queue/)
  assert.equal(queueTelegram(telegram,'',''),telegram)
})
