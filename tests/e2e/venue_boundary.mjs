import { chromium } from 'playwright-core'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import http from 'node:http'
const mode=process.argv[2]
assert(['live','mock'].includes(mode))
const mock=mode==='mock'
const costRun=mock && process.argv[3]==='cost'
const dir=costRun?'docs/evidence/venue-cost-1229/mock/':'docs/evidence/venue-boundary-1229/'+mode+'-final/'
let calls=0
fs.mkdirSync(dir,{recursive:true})
const server=http.createServer((req,res)=>{
  calls++
  const q=new URL(req.url,'http://localhost').searchParams
  const pois=[1,1,2,3,4,2,5,6,7].map(i=>({id:'SYN1229_'+i,name:'Fixture '+i,typecode:'080100',type:'Fixture',location:'119.401,26.081',address:'Test'}))
  res.setHeader('Content-Type','application/json')
  res.end(JSON.stringify(q.get('keywords')==='Fixture'?{status:'1',count:pois.length,pois}:{status:'0',info:'TEST_AMAP_ERROR',infocode:'10003'}))
})
if(mock)await new Promise(r=>server.listen(18829,'127.0.0.1',r))
const b=await chromium.launch({channel:'msedge'})
const log=[],seen=new Set(),root='http://127.0.0.1:5178'
try {
  const p=await b.newPage({viewport:{width:1440,height:900}})
  p.setDefaultTimeout(15000)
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
    for(const v of d.venues){assert(!seen.has(v.poiId));seen.add(v.poiId)}
    if(!mock)assert.equal(d.dataSource,'AMAP_V5')
    if(d.venues.length)await cards.first().scrollIntoViewIfNeeded()
    await p.screenshot({path:dir+name+'.png',animations:'disabled'})
    log.push({mode,name,source:d.dataSource,page:d.page,count:d.venues.length,unique:seen.size,cache:d.cacheUsed})
    console.log(name,d.dataSource,d.page.page,d.page.total,d.venues.length,seen.size)
    return d
  }
  const query=async k=>{const input=p.getByPlaceholder(/场馆名称或关键词/);await input.fill(k);await input.press('Enter')}
  const next=()=>p.locator('.pagination-bar .btn-next').click()
  let d=await step('default',()=>p.goto(root+'/student/ext/venues'))
  if(!mock){
    for(let i=2;i<=6;i++){
      d=await step('page'+i,next)
      assert.equal(d.page.page,i)
    }
    await p.locator('.el-select').nth(1).click()
    await p.waitForTimeout(450)
    await step('radius',()=>p.locator('.el-select-dropdown__item:visible').nth(2).click())
    d=await step('swim',()=>query('游泳'))
    assert(d.page.hasNext&&!d.page.totalLowerBound)
    while(d.page.hasNext)d=await step('tail'+d.page.page,next)
    assert.equal(seen.size,d.page.total)
    assert(await p.locator('.pagination-bar .btn-next').isDisabled())
    d=await step('empty',()=>query('ZZQNORESULT1229XYZ'))
    assert(!d.venues.length&&await p.getByText('附近没有找到符合条件的运动场所').isVisible())
  }else{
    assert(d.degraded&&d.cacheUsed)
    d=await step('cache2',next)
    assert(d.cacheUsed&&d.page.page===2)
    d=await step('no-cache',()=>query('ZZQNORESULT1229XYZ'))
    assert(d.degraded&&!d.cacheUsed&&await p.getByText('实时查询失败，暂无匹配缓存').isVisible())
    assert(!(await p.locator('main').innerText()).includes('已展示缓存数据'))
    d=await step('duplicate',()=>query('Fixture'))
    assert.equal(d.page.total,7)
    d=await step('duplicate2',next)
    assert.equal(seen.size,7)
    assert.equal(d.venues.length,2)
    if(costRun){
      assert.equal(calls,4)
      fs.writeFileSync(dir+'calls.json',JSON.stringify({mock:true,requests:log.length,upstream:calls}))
    }
  }
  fs.writeFileSync(dir+'results.json',JSON.stringify(log,null,2))
} finally {
  await b.close()
  if(mock)server.close()
}
