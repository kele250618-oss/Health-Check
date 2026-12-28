// Disposable local demo only. Never persist storage state, traces, form values or response bodies.
import { chromium } from 'playwright-core'
import { randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const db = 'health_check_a17_12281811'
const base = 'http://127.0.0.1:5178'
const api = base+'/api/v1'
const initial = process.env.A17_DEMO_PASSWORD
assert(initial && process.env.GUIDE_DB === db)
const prefix = 'sec1229_' + randomBytes(3).toString('hex')
const dir = 'docs/evidence/sec01c-roles/'+prefix
const records = []
let phase = 'isolation'
function sql(statement) {
  return execFileSync('D:/MySQL/MySQL Server 8.0/bin/mysql.exe',
    ['--no-defaults','--host=127.0.0.1','--port=3307','--user=root','-BN','--default-character-set=utf8mb4',db],
    {input:statement,encoding:'utf8',stdio:['pipe','pipe','pipe']}).trim()
}
function step(name) { phase = name; console.log(name) }
function check(name, actual, expected) {
  assert.deepEqual(actual,expected)
  records.push({phase,name,actual})
}
const idOf = user => Number(sql("SELECT id FROM users WHERE login='"+user+"'"))
const reset = id => '/admin/users/'+id+'/reset-password'
async function probe(ctx, path, status, code, body, noToken=false) {
  const options = {}
  if (body !== undefined) {
    options.method='POST'
    if (!noToken) {
      const token=(await (await ctx.request.get(api+'/auth/csrf')).json()).token
      assert(token)
      options.headers={'X-XSRF-TOKEN':token}
    }
    if (body) options.data=body
  }
  const res=await ctx.request.fetch(api+path,options)
  const data=await res.json()
  check(path,[res.status(),data.code],[status,code])
  return data
}
async function login(page,user,password,landing) {
  await page.goto(base+'/login')
  await page.locator('input:visible').first().fill(user)
  await page.locator('input[type=password]').fill(password)
  await page.getByRole('button',{name:/登录系统/}).click()
  await page.waitForURL(url=>url.pathname===landing)
  await page.locator('main').waitFor()
}
async function snapshot(page,name) {
  assert.equal(await page.locator('.reset-result__password:visible').count(),0)
  await page.screenshot({path:dir+'/'+name+'.png',animations:'disabled',mask:[page.locator('input[type=password]')]})
}
async function search(page,login) {
  const ready=page.waitForResponse(res=>res.url().includes('/admin/users?') && res.url().includes(login))
  await page.getByPlaceholder('搜索姓名或账号').fill(login)
  await ready
  const row=page.locator('tr').filter({has:page.locator('.account-login[title="'+login+'"]')})
  await row.waitFor()
  return row
}
const browser=await chromium.launch({channel:'msedge'})
const context=()=>browser.newContext({viewport:{width:1520,height:960}})
try {
  assert.equal(sql('SELECT database()'),db)
  assert(sql('SELECT @@datadir').replaceAll('\\','/').replaceAll('//','/').endsWith('/Health Check/.runtime/mysql/data/'))
  assert.equal(sql('SELECT version FROM flyway_schema_history ORDER BY installed_rank DESC LIMIT 1'),'23')
  const roles=['student','teacher','admin']
  const actor=idOf('admin')
  assert(actor>0)
  const auditStart=Number(sql('SELECT COALESCE(MAX(id),0) FROM audit_logs'))
  const fixtures=[...roles,'disabled']
  sql("INSERT INTO users(login,password_hash,display_name,role,enabled) "+
    fixtures.map(role=>"SELECT '"+prefix+"_"+role+"',password_hash,'Fixture "+role+"','"+(role==='disabled'?'STUDENT':role.toUpperCase())+"',"+Number(role!=='disabled')+" FROM users WHERE login='student_a'").join(' UNION ALL '))
  const disabled=idOf(prefix+'_disabled')
  const target=idOf(prefix+'_admin')
  assert(disabled && target)
  console.log(prefix)
  const manager=await context()
  const consolePage=await manager.newPage()
  step('operator')
  await login(consolePage,'admin',initial,'/admin')
  await consolePage.goto(base+'/admin/users')
  const me=await probe(manager,'/me',200)
  check('actor',[me.id,me.role],[actor,'ADMIN'])
  mkdirSync(dir,{recursive:true})
  for (const [name,id,code] of [['admin',actor,'CANNOT_RESET_SELF'],[prefix+'_disabled',disabled,'USER_DISABLED']]) {
    step(code)
    const row=await search(consolePage,name)
    check('reset hidden',await row.getByText('重置密码').count(),0)
    await probe(manager,reset(id),422,code,null)
  }
  step('CSRF')
  await probe(manager,reset(target),403,'CSRF_INVALID',null,true)
  for(const role of roles) {
    const user=prefix+'_'+role
    const id=idOf(user)
    assert(id && id!==actor)
    const state=()=>sql('SELECT must_change_password,credential_version FROM users WHERE id='+id)
    step(role+' old session')
    const old=await context()
    const oldPage=await old.newPage()
    await login(oldPage,user,initial,'/'+role)
    const current=await probe(old,'/me',200)
    check('identity',[current.id,current.role],[id,role.toUpperCase()])
    if(role!=='admin') {
      await probe(old,reset(target),403,'FORBIDDEN',null)
      await oldPage.goto(base+'/admin/users')
      await oldPage.waitForURL(url=>url.pathname==='/forbidden')
      await snapshot(oldPage,role+'-denied')
    }
    await oldPage.goto('about:blank')
    step(role+' reset')
    check('before',state(),'0\t0')
    const row=await search(consolePage,user)
    await row.getByText('重置密码').click()
    const confirm=consolePage.locator('.el-message-box')
    await confirm.waitFor()
    assert((await confirm.innerText()).includes(user))
    await snapshot(consolePage,role+'-confirm')
    const response=consolePage.waitForResponse(r=>r.url()===api+reset(id) && r.request().method()==='POST')
    await confirm.getByRole('button',{name:'重置密码'}).click()
    const result=await response
    check('reset HTTP',result.status(),200)
    const field=consolePage.locator('.reset-result__password input')
    const temporary=await field.inputValue()
    assert(temporary && temporary!==initial)
    await consolePage.getByText('我已告知，关闭').click()
    await field.waitFor({state:'hidden'})
    await consolePage.waitForTimeout(450)
    assert(!await consolePage.evaluate(secret=>[...document.querySelectorAll('input')].some(i=>i.value===secret) ||
      [localStorage,sessionStorage].some(store=>JSON.stringify(store).includes(secret)),temporary))
    check('reset flag/version',state(),'1\t1')
    step(role+' invalidation')
    await probe(old,'/me',401,'SESSION_REVOKED')
    await old.close()
    const fresh=await context()
    await probe(fresh,'/sessions',401,'INVALID_CREDENTIALS',{login:user,password:initial})
    const page=await fresh.newPage()
    step(role+' mandatory')
    await login(page,user,temporary,'/account')
    check('must change',(await probe(fresh,'/me',200)).mustChangePassword,true)
    await probe(fresh,'/notifications',403,'PASSWORD_CHANGE_REQUIRED')
    for (const route of ['/'+role,'/register','/forgot-password']) {
      await page.goto(base+route)
      await page.waitForURL(url=>url.pathname==='/account')
      await page.getByText('管理员已重置你的密码，请先修改密码后继续使用').waitFor()
      check('guard '+route,new URL(page.url()).pathname,'/account')
    }
    await snapshot(page,role+'-mandatory')
    // Keep a second real login idle so session probes cannot consume its first 401.
    const sibling=await context()
    const siblingPage=await sibling.newPage()
    await login(siblingPage,user,temporary,'/account')
    check('second login forced',(await probe(sibling,'/me',200)).mustChangePassword,true)
    await siblingPage.goto('about:blank')
    step(role+' change')
    const next=randomBytes(20).toString('hex')+'Ab9!'
    const fields=page.locator('input[type=password]:visible')
    for(const [i,value] of [temporary,next,next].entries()) await fields.nth(i).fill(value)
    const changed=page.waitForResponse(r=>r.url()===api+'/me/password')
    await page.getByRole('button',{name:/^修改密码$/}).click()
    check('change HTTP',(await changed).status(),204)
    await page.waitForURL(base+'/login**')
    check('changed flag/version',state(),'0\t2')
    await probe(sibling,'/me',401,'SESSION_REVOKED')
    await sibling.close()
    await fresh.close()
    step(role+' relogin')
    const final=await context()
    await probe(final,'/sessions',401,'INVALID_CREDENTIALS',{login:user,password:temporary})
    const home=await final.newPage()
    await login(home,user,next,'/'+role)
    const after=await probe(final,'/me',200)
    check('relogin',[after.id,after.role,after.mustChangePassword],[id,role.toUpperCase(),false])
    await home.goto(base+'/forgot-password?role='+role)
    await home.locator('.guide-card').waitFor()
    await snapshot(home,role+'-guide')
    await home.goto(base+'/register')
    await home.locator('.guide-card').waitFor()
    await home.locator('.guide-btn').click()
    await home.waitForURL(url=>url.pathname==='/'+role)
    await final.close()
    step(role+' audit')
    const audits=sql("SELECT id,actor_id,action,target_type,target_id,reason,created_at FROM audit_logs WHERE target_type='USER' AND target_id="+id+" AND action IN ('USER_PASSWORD_RESET','USER_PASSWORD_CHANGE') ORDER BY id")
    assert([temporary,initial,next].every(s=>!audits.includes(s)))
    const rows=audits.split('\n').map(line=>line.trim().split('\t'))
    check('actor/action/type/target',rows.map(r=>r.slice(1,5)),[[String(actor),'USER_PASSWORD_RESET','USER',String(id)],[String(id),'USER_PASSWORD_CHANGE','USER',String(id)]])
    records.push({phase,ids:rows.map(r=>r[0]),timestamps:rows.map(r=>r.at(-1)),passwordFound:false})
  }
  check('disabled reset audit count',sql("SELECT COUNT(*) FROM audit_logs WHERE target_type='USER' AND target_id="+disabled+" AND action='USER_PASSWORD_RESET'"),'0')
  check('operator self reset audit count',sql("SELECT COUNT(*) FROM audit_logs WHERE id>"+auditStart+" AND actor_id="+actor+" AND target_id="+actor+" AND action='USER_PASSWORD_RESET'"),'0')
  writeFileSync(dir+'/results.json',JSON.stringify({db,prefix,edge:browser.version(),records},null,2))
  console.log('PASS',records.length)
} catch(e) {
  // Do not dump browser call logs, API bodies, SQL or input values.
  console.error('Stopped',phase,e.name,e.stack?.split('\n').find(line=>line.includes('sec01c_roles.mjs:'))?.match(/mjs:\d+/)?.[0])
  process.exitCode=1
} finally {await browser.close()}
