import { chromium } from 'playwright-core'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const mode=process.argv[2]
assert(['before','after'].includes(mode))
const dir='docs/evidence/venue-cost-1229/'+mode+'/'
fs.mkdirSync(dir,{recursive:true})
const windows=()=>Array.from(fs.readFileSync('backend/target/cost-'+mode+'/boot.log','utf8').matchAll(/AMAP_SEND window=(\d+)/g),m=>Number(m[1]))
let start=windows().length
const pages=new Map()
const b=await chromium.launch({channel:'msedge'})
const log=[],seen=new Set(),root='http://127.0.0.1:5178'
try {
  const p=await b.newPage({viewport:{width:1440,height:900}})
  p.setDefaultTimeout(45000)
  p.on('response',r=>{if(r.url().endsWith('/sessions'))console.log('login',r.status())})
  await p.goto(root+'/login')
  await p.locator('.account').filter({hasText:'student_a'}).first().click()
  await p.locator('.login-submit').click()
  await p.waitForURL(root+'/student**')
  async function step(name,action){
    const response=p.waitForResponse(r=>r.url().includes('/venues/search'))
    await action()
    const d=await (await response).json()
    await p.waitForTimeout(650)
    const cards=p.locator('.venue-card')
    assert.equal(await cards.count(),d.venues.length)
    if(d.page.page===1)seen.clear()
    const ids=d.venues.map(v=>v.poiId)
    if(pages.has(d.page.page))assert.deepEqual(ids,pages.get(d.page.page))
    else for(const id of ids){assert(!seen.has(id));seen.add(id)}
    pages.set(d.page.page,ids)
    const sends=windows().slice(start)
    start+=sends.length
    assert.equal(d.dataSource,'AMAP_V5')
    if(d.venues.length)await cards.first().scrollIntoViewIfNeeded()
    await p.screenshot({path:dir+name+'.png',animations:'disabled'})
    log.push({mode,name,source:d.dataSource,page:d.page.page,sends,count:d.venues.length,unique:seen.size,cache:d.cacheUsed})
    console.log(name,sends,d.dataSource,d.page.page,d.page.total,d.venues.length,seen.size)
    return d
  }
  const query=async k=>{const input=p.getByPlaceholder(/场馆名称或关键词/);await input.fill(k);await input.press('Enter')}
  const next=()=>p.locator('.pagination-bar .btn-next').click()
  let d=await step('default',()=>p.goto(root+'/student/ext/venues'))
  for(const i of [2,3,4,5,6,5,6]){
    d=await step('step'+log.length,i<d.page.page?()=>p.locator('.pagination-bar .btn-prev').click():next)
    assert.equal(d.page.page,i)
  }
  assert.equal(seen.size,30)
  const total=log.flatMap(x=>x.sends).length
  assert(total>0)
  console.log('actual sends',total)
  fs.writeFileSync(dir+'results.json',JSON.stringify({total,log},null,2))
}finally{await b.close()}
