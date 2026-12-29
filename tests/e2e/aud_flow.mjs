// Isolated Playwright acceptance. See docs/test-record.md §40 for the dedicated launch settings.
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const root = fileURLToPath(new URL('../../', import.meta.url))
const log = fs.readFileSync(path.join(root,'backend/target/aud-server.log'),'utf8')
assert.match(log,/Database: jdbc:mysql:\/\/127\.0\.0\.1:3307\/health_check_test /)
assert.match(log,/Tomcat started on port 18089 /)
const base = 'http://127.0.0.1:5173'
const out = path.join(root,'docs/evidence/aud-e2e')
fs.mkdirSync(out,{recursive:true})
const browser = await chromium.launch({executablePath:process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true})
const start=Date.now()
const errors=[]
let page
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
const batch=async ruleSetId=>(await api('/classes/1/batches','POST',{name:'浏览器验收 '+Date.now(),term:'合成演示',ruleSetId})).id
try{
  await login('admin','admin')
  const state=await api('/growth/ai/model')
  assert(state.options.some(o=>o.key==='primary'&&o.model==='local-e2e'),'dedicated model fixture required')
  for(const [id,sex] of [[4,'MALE'],[5,'FEMALE'],[6,'MALE']]) await api('/admin/users/'+id+'/profile','PUT',{sex,grade:'UG1'})
  await login('teacher1','teacher')
  const id=await batch(2)
  const url='/teacher/batches/'+id
  await go(url)
  const row=login=>page.locator('tr.el-table__row').filter({hasText:login}).first()
  await button('申请免测',row('student_c')).click()
  const dialog=page.locator('.el-message-box')
  await dialog.locator('textarea').fill('虚构演示：申请本批次免测')
  await shot('01-exemption',dialog)
  const [applied]=await Promise.all([wait('/exemptions'),button('提交申请',dialog).click()])
  const exemption=await applied.json()
  assert.equal(exemption.studentId,6)
  assert.equal(exemption.status,'PENDING')
  await page.waitForLoadState('networkidle')
  await button('申请免测',row('student_c')).waitFor({state:'hidden'})
  assert.equal((await api('/batches/'+id+'/roster')).find(r=>r.studentId===6).testId,null)
  await shot('02-pending',page.locator('.el-table:visible').first())
  await button('无法测试',row('student_b')).click()
  await page.getByText(/无法测试，草稿待补测/).waitFor()
  const missing=(await api('/batches/'+id+'/roster')).find(r=>r.studentId===5)
  assert.equal(missing.status,'DRAFT')
  assert.equal((await api('/tests/'+missing.testId)).results.length,0)
  await button('快速录入',row('student_b')).click()
  await page.getByText('学生评分分组 UG1_F').waitFor()
  const entry=page.locator('.entry-grid')
  const input=code=>page.locator('.entry-item').filter({has:page.getByText(code,{exact:true})}).locator('input')
  await input('situp').waitFor()
  assert.equal(await input('pullup').count(),0)
  await shot('03-female-missing',entry)
  await go(url+'?tab=entry')
  await input('pullup').waitFor()
  assert.equal(await button('申请免测',entry).count(),1)
  await button('申请免测',entry).click()
  await dialog.waitFor()
  await page.keyboard.press('Escape')
  await dialog.waitFor({state:'hidden'})
  assert.match(await input('run50').getAttribute('placeholder'),/非零进位/)
  assert.match(await input('jump').getAttribute('placeholder'),/取整/)
  await input('run50').fill('6.79')
  await input('jump').fill('273.99')
  await button('因故',entry).click()
  await page.getByText(/因故，草稿待补测/).waitFor()
  const draft=(await api('/batches/'+id+'/roster')).find(r=>r.studentId===4)
  const results=(await api('/tests/'+draft.testId)).results
  assert.equal(results.length,2)
  assert.equal(+results.find(r=>r.itemCode==='run50').value,6.8)
  assert.equal(+(await input('run50').inputValue()),6.8)
  await go(url)
  await button('快速录入',row('student_a')).click()
  await page.getByText('学生评分分组 UG1_M').waitFor()
  await page.getByText('待补测 · 缺项留空，不计零分').waitFor()
  assert.equal(+(await input('run50').inputValue()),6.8)
  assert.equal(+(await input('jump').inputValue()),273)
  await shot('04-partial',entry)
  for(const [code,value] of Object.entries({height:'175.15',weight:'70',run50:'6.79',vital_capacity:'5040.9',sit_reach:'-1.25',pullup:'19',run1000:'197'})) await input(code).fill(value)
  const [scored]=await Promise.all([wait('/score'),button('保存并计算评分').click()])
  const score=await scored.json()
  assert.equal(+score.results.find(r=>r.itemCode==='run50').points,95)
  await page.waitForLoadState('networkidle')
  assert.equal(+(await input('run50').inputValue()),6.8)
  assert.equal(await input('jump').inputValue(),'273')
  await shot('05-scored',entry)
  await button('完整评分与复核页').click()
  const run=page.locator('.score-row').filter({hasText:'run50'}).first()
  await run.waitFor()
  assert.equal(await run.locator('.points').innerText(),'95.0')
  assert.equal(await run.locator('.score-row__value b').innerText(),'6.8')
  await shot('05b-score-95',run)
  const csvId=await batch(2)
  await go('/teacher/batches/'+csvId+'?tab=import')
  async function upload(time){
    const [res]=await Promise.all([wait('/preview'),page.locator('input[type=file]').setInputFiles({name:'test.csv',mimeType:'text/csv',buffer:Buffer.from('student_login,item_code,value,unit\nstudent_a,run50,'+time+',s\nstudent_a,jump,205.9,cm\n')})])
    return res.json()
  }
  assert.equal((await upload('6.791')).status,'INVALID')
  const preview=await upload('6.79')
  assert.equal(preview.status,'READY')
  assert.equal(+preview.rows[0].value,6.8)
  assert.equal(+preview.rows[1].value,205)
  await shot('06-csv',page.locator('.el-tab-pane:visible').first())
  const [commit]=await Promise.all([wait('/commit'),page.getByRole('button',{name:/确认导入/}).click()])
  assert.equal((await commit.json()).importedRows,2)
  await go('/teacher/batches/'+await batch(1)+'?tab=entry')
  assert.match(await input('run50').getAttribute('placeholder'),/两位/)
  await input('run50').fill('7.99')
  const [demo]=await Promise.all([wait('/results','PUT'),button('保存草稿').click()])
  assert.equal(+(await demo.json()).results[0].value,7.99)
  await shot('07-demo',entry)
  await api('/growth/ai/model','POST',{key:'auto'},403)
  const unknown=await page.goto(base+'/api/v1/aud-unknown')
  assert.equal(unknown.status(),404)
  assert.equal((await unknown.json()).code,'NOT_FOUND')
  assert.equal(unknown.headers()['x-content-type-options'],'nosniff')
  assert.equal(unknown.headers()['x-frame-options'],'DENY')
  assert.match(unknown.headers()['cache-control'],/no-store/)
  await shot('14-not-found',page.locator('pre'))
  console.log('PASS authenticated 404')
  await login('student_a','student')
  await api('/growth/ai/model','POST',{key:'auto'},403)
  await go('/admin/ext/model-console')
  assert.equal(new URL(page.url()).pathname,'/forbidden')
  await go('/student/growth/meals')
  await page.getByRole('tab',{name:'自由查询'}).click()
  await page.locator('.model-route-bar').waitFor()
  assert.equal(await page.locator('.model-route-bar .el-select').count(),0)
  await shot('08-readonly',page.locator('.model-route-bar'))
  // Two deterministic HTTP fixtures only. The authenticated app and all other endpoints are real.
  let conflict=true
  await page.route(/\/api\/v1\/ext\/students\/me\/(reports\/layered|quality-evaluation)$/,async route=>{
    const conflicts=conflict ? [{type:'POINTS',itemCode:'run50',claimed:'100',actual:'95',message:'合成演示 · 单项分值不同'}] : []
    const ai={status:conflict?'CONFLICT':'SUCCESS',aiGenerated:true,providerCode:'E2E MOCK',actualModelVersion:'合成夹具',promptVersion:'test',createdAt:'2026-12-26T20:00:00',output:{summary:'模拟解读原文，仅供界面验收。',strengths:['保持参与。'],growthDirections:['按实际情况安排活动。']},conflicts,disclaimerText:'测试夹具，仅供参考。'}
    await route.fulfill({json:{testId:1,total:95,grade:'优秀',measured:[],ruleResult:[],ai,conflicts}})
  })
  await go('/student/ext/report')
  const boxes=page.locator('.conflict-box')
  assert.equal(await boxes.count(),2)
  for(let i=0;i<2;i++){
    assert.match(await boxes.nth(i).innerText(),/冲突仅提示，以规则层为准/)
    assert.match(await boxes.nth(i).innerText(),/95/)
  }
  await shot('09-report-mock',page.locator('.ai-panel'))
  await shot('10-quality-mock',page.locator('.quality-result'))
  conflict=false
  await page.reload({waitUntil:'networkidle'})
  assert.equal(await boxes.count(),0)
  assert.match(await page.locator('.quality-result').innerText(),/AI 生成完成/)
  await shot('11-success-mock',page.locator('.quality-result'))
  await login('admin','admin')
  // 保证可重复执行：若上一轮中途失败停留在 MANUAL，先通过接口恢复 AUTO，避免首次选择 primary 与当前值相同而不触发切换请求。
  const routeBefore = await api('/growth/ai/model')
  if (routeBefore.mode !== 'AUTO' || routeBefore.selectedKey) {
    await api('/growth/ai/model', 'POST', { key: 'auto' })
  }
  await go('/admin/ext/model-console')
  // 2026-12-26 四页签改造后，模型路由组件在第二个「模型路由」页签内；先切页签再做只读路由校验。
  // 刷新页面后 el-tabs 会回到默认「模型渠道」页签，因此每次 reload 后都要重新激活「模型路由」。
  const activateRoutingTab = async () => {
    const routingTab = page.locator('.el-tabs__item', { hasText: '模型路由' }).first()
    if (await routingTab.count()) {
      await routingTab.click()
      await page.waitForTimeout(300)
    }
  }
  await activateRoutingTab()
  const control=page.locator('.growth-route')
  await control.locator('.el-select').waitFor()
  for(const [key,mode] of [['primary','MANUAL'],['auto','AUTO']]){
    await activateRoutingTab()
    await control.locator('.el-select').click()
    const [switched]=await Promise.all([wait('/growth/ai/model'),page.locator('.el-select-dropdown__item:visible').filter({hasText:key==='primary'?'local-e2e':'自动路由'}).first().click()])
    assert.equal((await switched.json()).mode,mode)
    await page.reload({waitUntil:'networkidle'})
    await activateRoutingTab()
    assert.equal((await api('/growth/ai/model')).mode,mode)
    await shot(mode==='MANUAL'?'12-manual':'13-auto',control)
  }
  assert.deepEqual(errors,[])
  console.log('PASS serial browser flow',Date.now()-start,'ms')
} catch(e) {
  console.error(e.message.slice(0,550),errors.slice(0,2),page?.url())
  if(page && !page.url().endsWith('/login')) await page.screenshot({path:path.join(root,'backend/target/aud-failure.png')}).catch(()=>{})
  process.exitCode=1
} finally {await browser.close()}
