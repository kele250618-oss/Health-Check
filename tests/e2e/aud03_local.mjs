// Isolated Playwright acceptance. See docs/test-record.md §41 for the dedicated launch settings.
import { createServer } from 'node:http'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const root = fileURLToPath(new URL('../../', import.meta.url))
const log = fs.readFileSync(path.join(root,'backend/target/aud03-server.log'),'utf8')
assert.match(log,/Database: jdbc:mysql:\/\/127\.0\.0\.1:3307\/health_check_test /)
assert.match(log,/Tomcat started on port 18089 /)
const base = 'http://127.0.0.1:5173'
const out = path.join(root,'docs/evidence/aud03-local')
fs.mkdirSync(out,{recursive:true})
const launch = () => chromium.launch({executablePath:process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true})
const start=Date.now()
let providerSetup=false
const errors=[]
let browser, page
async function go(url) {
  await page.goto(base+url,{waitUntil:'networkidle'})
}
async function login(name,role){
  if(page) await page.context().close()
  page=await browser.newPage({viewport:{width:1536,height:1800}, locale:'zh-CN'})
  page.setDefaultTimeout(6500)
  page.on('response',r=>{if(r.status()>=400)console.log(r.status(),new URL(r.url()).pathname)})
  page.on('pageerror',e=>errors.push(e.message))
  await go('/login')
  await page.locator('.account',{hasText:name}).first().click()
  await page.locator('.login-submit').click()
  await page.waitForURL(url=>url.pathname.startsWith('/'+role))
  await page.waitForLoadState('networkidle')
  console.log('login',name)
}
async function api(url,method='GET',data,status=200){
  const request=page.request
  const token=(await (await request.get(base+'/api/v1/auth/csrf')).json()).token
  const res=await request.fetch(base+'/api/v1'+url,{method,data,headers:{'X-XSRF-TOKEN':token}})
  assert.equal(res.status(),status,url+' HTTP '+res.status())
  return res.json()
}
async function shot(name,target=page){
  await page.waitForTimeout(400)
  await target.screenshot({path:path.join(out,name+'.png'),animations:'disabled'})
  console.log('PASS',name)
}
const button=(name,el=page)=>el.getByRole('button',{name,exact:true})
const wait=(end,method='POST')=>page.waitForResponse(r=>r.url().endsWith(end)&&r.request().method()===method,{timeout:10000})

const mysql=process.env.MYSQL_EXE || 'D:/MySQL/MySQL Server 8.0/bin/mysql.exe'
function sql(query){
  return execFileSync(mysql,['--no-defaults','--host=127.0.0.1','--port=3307','--protocol=TCP','--user=root',
    '--default-character-set=utf8mb4','-BN','health_check_test','-e',query],{encoding:'utf8',windowsHide:true}).trim()
}
assert.equal(sql("SELECT DATABASE(),@@port"),'health_check_test\t3307')
assert.equal(sql("SELECT COUNT(*),SUM(login NOT IN ('admin','teacher1','teacher2','student_a','student_b','student_c')) FROM users"),'6\t0')
const cfg='ext_llm_provider_cfg'
const enabled=()=>sql("SELECT IFNULL(GROUP_CONCAT(id ORDER BY id),'') FROM "+cfg+" WHERE is_enabled=1")
const original=enabled()
assert.match(original,/^([0-9]+(,[0-9]+)*)?$/)
assert.equal(sql("SELECT COUNT(*) FROM "+cfg+" WHERE is_default=1 OR (provider_code='aud03mock' AND is_enabled=1)"),'0')
let conflict=false
const calls=[], evidence=[]
const mock=createServer(async (req,res)=>{
  try{
    assert.equal(req.method,'POST')
    assert.equal(req.url,'/v1/chat/completions')
    let raw=''
    req.setEncoding('utf8')
    for await (const chunk of req) raw+=chunk
    const body=JSON.parse(raw)
    const user=body.messages.find(m=>m.role==='user').content
    let content='OK'
    if(user!=='ping'){
      const snapshot=JSON.parse(user)
      assert(snapshot.snapshotVersion)
      const quality=!!snapshot.qualityInputs
      const item=snapshot.items.find(i=>i.itemCode==='run50') || snapshot.items.find(i=>i.points!=='')
      const code=quality?'TOTAL':item.itemCode
      const actual=Number(quality?snapshot.total:item.points)
      assert(Number.isFinite(actual))
      const claimed=conflict ? actual+1 : actual
      const summary=quality?'综合自评与体测结果可用于回顾日常参与情况，建议在教师指导下逐步建立稳定的活动习惯。':
        '本次体测已记录各项表现，建议在体育教师指导和健康筛查的前提下，根据个人情况安排适量活动，注意休息。'
      const output={summary,strengths:['能够持续参与体测并记录表现。'],numericClaims:[{itemCode:code,points:claimed}]}
      if(quality) Object.assign(output,{growthDirections:['与教师一起回顾每周的活动安排。'],boundaryNote:'仅供综合素质评价参考，不作为评价结论。'})
      else output.suggestions=['在体育教师指导和健康筛查前提下循序渐进地练习。']
      calls.push({biz:quality?'QUALITY_EVAL':'REPORT_EXPLAIN',code,actual,claimed,summary})
      content=JSON.stringify(output)
    }
    res.writeHead(200,{'Content-Type':'application/json; charset=utf-8'})
    res.end(JSON.stringify({model:'aud03-local-mock',choices:[{message:{role:'assistant',content}}]}))
  } catch(e){console.error('Mock error',e.name);res.writeHead(400);res.end()}
})
const provider={providerCode:'aud03mock',providerName:'本地验收模型',modelName:'aud03-local-mock',
  baseUrl:'http://127.0.0.1:18765/v1',apiKey:'synthetic-only-no-credential',priority:1,timeoutMs:5000,maxRetries:0,isEnabled:true}
function verifyDB(ai,biz,testId) {
  assert(Number.isSafeInteger(ai.id))
  const row=sql("SELECT JSON_OBJECT('status',status,'testId',test_record_id,'biz',biz_type,'provider',provider_code,'data',output_json) FROM ext_llm_analysis_output WHERE id="+ai.id)
  const stored=JSON.parse(row.replaceAll('\\\\','\\'))
  assert.equal(stored.testId,testId)
  assert.equal(stored.biz,biz)
  assert.equal(stored.status,ai.status)
  assert.equal(stored.provider,'aud03mock')
  assert.deepEqual(stored.data.conflicts,ai.conflicts)
  assert.deepEqual(stored.data.advice??stored.data.output,ai.output)
  const events=sql("SELECT id,event_type,IFNULL(conflict_detail,'null') FROM ext_ai_audit_log WHERE analysis_output_id="+ai.id+" ORDER BY id").split(/\r?\n/).map(line=>line.split('\t'))
  assert.deepEqual(events.map(e=>e[1]),conflict?['LLM_CALL','CONFLICT_DETECTED']:['LLM_CALL'])
  if(conflict) assert.deepEqual(JSON.parse(events[1][2]),ai.conflicts)
  return events.map(([id,event])=>({id:Number(id),event}))
}
try{
  await new Promise((resolve,reject)=>mock.once('error',reject).listen(18765,'127.0.0.1',resolve))
  browser=await launch()
  await login('admin','admin')
  assert.equal((await api('/growth/ai/model')).externalEnabled,false)
  const prior=sql("SELECT id FROM "+cfg+" WHERE provider_code='aud03mock' AND model_name='aud03-local-mock'")
  assert.match(prior,/^\d*$/)
  providerSetup=true
  if(original) sql('UPDATE '+cfg+' SET is_enabled=0 WHERE id IN ('+original+')')
  const endpoint='/ext/admin/providers'
  const created=await api(endpoint+(prior?'/'+prior:''),prior?'PUT':'POST',provider)
  assert.equal(enabled(),String(created.id))
  assert.equal((await api(endpoint+'/'+created.id+'/probe','POST')).healthy,true)
  await login('student_a','student')
  const reportPath='/student/ext/report'
  const baseApi='/ext/students/me'
  await go(reportPath)
  const initial=await api(baseApi+'/reports/layered')
  assert(initial.ruleResult.length>0)
  const facts=r=>[r.testId,r.total,r.measured,r.ruleResult]
  for(const flag of [false,true]){
    conflict=flag
    const status=flag?'CONFLICT':'SUCCESS'
    const ids=[]
    for(const quality of [false,true]){
      const biz=quality?'QUALITY_EVAL':'REPORT_EXPLAIN'
      const panel=page.locator(quality?'.quality-result':'.ai-panel')
      const action=page.getByRole('button',{name:quality?/生成发展性参考描述/:/生成 AI 解读/})
      const before=calls.length
      const [res]=await Promise.all([wait(quality?'/quality-evaluation':'/reports/explain'),action.click()])
      assert.equal(res.status(),200)
      const data=await res.json()
      const ai=data.ai
      console.log(biz,ai.status,'output',ai.id,'mock requests',calls.length)
      assert.equal(ai.status,status)
      assert.equal(ai.providerCode,'aud03mock')
      assert.equal(ai.aiGenerated,true)
      assert.equal(calls.length,before+1)
      const call=calls.at(-1)
      assert.equal(call.biz,biz)
      assert.equal(call.actual,Number(quality?initial.total:initial.ruleResult.find(i=>i.itemCode===call.code).points))
      assert.equal(ai.output.summary,call.summary)
      assert.equal(ai.conflicts.length,flag?1:0)
      if(!quality){
        assert.deepEqual(facts(data),facts(initial))
        assert.deepEqual(data.conflicts,ai.conflicts)
      }
      if(flag){
        const c=ai.conflicts[0]
        assert.equal(c.type,quality?'TOTAL_MISMATCH':'ITEM_MISMATCH')
        assert.equal(c.itemCode,call.code)
        assert.equal(Number(c.actual),call.actual)
        assert.equal(Number(c.claimed),call.claimed)
      }
      const events=verifyDB(ai,biz,initial.testId)
      ids.push(ai.id)
      await panel.getByText(flag?'存在数值冲突':'AI 生成完成',{exact:false}).first().waitFor()
      await panel.getByText(call.summary,{exact:true}).waitFor()
      const alert=panel.locator('.conflict-box')
      if(flag){
        await alert.waitFor()
        const text=await alert.innerText()
        assert.match(text,/冲突仅提示，以规则层为准/)
        assert(text.includes(ai.conflicts[0].message))
        assert(!text.includes('已拦截'))
      }else{
        assert.equal(await alert.count(),0)
        assert.match(await panel.innerText(),/AI 生成完成/)
      }
      const file=(flag?'conflict':'success')+'-'+(quality?'quality':'report')
      await shot(file,panel)
      evidence.push({biz,status,outputId:ai.id,events,conflicts:ai.conflicts.length,file:file+'.png'})
    }
    const csv=await page.request.get(base+'/api/v1'+baseApi+'/reports/export?testId='+initial.testId)
    assert.equal(csv.status(),200)
    const exportText=await csv.text()
    assert.equal(exportText.includes('冲突提示'),flag)
    assert(!exportText.includes('冲突拦截'))
    await page.reload({waitUntil:'networkidle'})
    assert.equal(await page.locator('.conflict-box').count(),flag?2:0)
    const latest=await api(baseApi+'/reports/layered')
    assert.deepEqual(facts(latest),facts(initial))
    assert.equal(latest.ai.id,ids[0])
    assert.equal((await api(baseApi+'/quality-evaluation')).ai.id,ids[1])
  }
  assert.equal(calls.length,4)
  assert.deepEqual(errors,[])
  const durationMs=Date.now()-start
  fs.writeFileSync(path.join(out,'audit.json'),JSON.stringify({finishedAt:new Date().toISOString(),durationMs,modelCalls:calls.length,evidence},null,2)+'\n')
  console.log('PASS',durationMs,'ms')
}finally{
  try{
    if(providerSetup) sql("UPDATE "+cfg+" SET is_enabled=0 WHERE provider_code='aud03mock' AND model_name='aud03-local-mock'")
    if(providerSetup && original) sql('UPDATE '+cfg+' SET is_enabled=1 WHERE id IN ('+original+')')
    assert.equal(enabled(),original)
    console.log('Provider flags restored')
  }finally{
    mock.close()
    mock.closeAllConnections()
    await browser?.close()
  }
}
