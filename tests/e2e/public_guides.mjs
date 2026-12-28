// Isolated V23 demo only. Requires a fresh guide_forced_1229 fixture (must_change_password=1).
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'

const base = 'http://127.0.0.1:5178'
const dir = 'docs/evidence/public-guides-1229'
const password = process.env.A17_DEMO_PASSWORD
assert(password && process.env.GUIDE_DB === 'health_check_a17_12281811')
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'msedge' })
const records = []
const errors = []
const csrf = 'GET /api/v1/auth/csrf 200'
const forgot = '/forgot-password'
const register = '/register'
async function scenario(name, width, colorScheme, account) {
  const page = await browser.newPage({ viewport: { width, height: 844 }, colorScheme })
  const requests = []
  page.on('pageerror', e => errors.push(e.name))
  page.on('request', req => {
    const path = new URL(req.url()).pathname
    if (path.startsWith('/api/') || ['fetch','xhr'].includes(req.resourceType())) {
      const item = { path: req.method() + ' ' + path }
      requests.push(item)
      req.response().then(res => { item.status = res?.status() })
    }
  })
  const settle = async () => {
    await page.waitForLoadState('networkidle')
    await page.waitForTimeout(350)
  }
  async function record(step, expected) {
    await settle()
    const calls = requests.splice(0).map(r => r.path + ' ' + r.status)
    records.push({ name, width, colorScheme, step, path: new URL(page.url()).pathname, calls })
    console.log(name, step, calls.join(', '))
    if (expected) assert.deepEqual(calls, expected)
    return calls
  }
  const shot = file => page.screenshot({path: dir + '/' + name + '-' + file + '.png', fullPage:true, animations:'disabled'})
  const check = async () => {
    await page.locator('.guide-card').waitFor()
    assert.equal(await page.locator('form,input,textarea,button').count(), 0)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    assert.equal(await page.locator('html').evaluate(el => el.classList.contains('dark')),colorScheme==='dark')
  }
  async function login(user, secret) {
    await page.locator('input:visible').first().fill(user)
    await page.locator('input[type=password]').fill(secret)
    await page.getByRole('button',{name:/登录系统/}).click()
    await page.waitForURL(url => url.pathname !== '/login')
  }
  try {
    if (account) {
      await page.goto(base + '/login')
      await page.locator('input[type=password]').waitFor()
      await record('login-page')
      await login(account,password)
      const calls = await record('login')
      assert(calls.includes(csrf))
      if (account === 'guide_forced_1229') {
        for (const path of [forgot+'?role=admin',register]) {
          await page.goto(base + path)
          await page.waitForURL(url => url.pathname === '/account')
          await page.getByText('管理员已重置你的密码，请先修改密码后继续使用').waitFor()
          assert.equal(await page.locator('.guide-card').count(),0)
          const redirected = await record('blocked '+path)
          assert.deepEqual(redirected.slice(0,2),[csrf,'GET /api/v1/me 200'])
        }
        await shot('account')
        const next = randomBytes(18).toString('hex')+'Ab9!'
        const fields = page.locator('input[type=password]:visible')
        for(const [i,value] of [password,next,next].entries()) await fields.nth(i).fill(value)
        await page.getByRole('button',{name:/^修改密码$/}).click()
        await page.waitForURL(base+'/login**')
        assert((await record('change')).includes('PUT /api/v1/me/password 204'))
        await login(account,next)
        await page.waitForURL(base+'/student**')
        await record('relogin')
      }
    }
    const initial = [csrf,'GET /api/v1/me '+(account?'200':'401')]
    for (const path of [register,forgot]) {
      await page.goto(base+path)
      await check()
      await record('cold '+path,initial)
      if(path===register) await shot('register')
    }
    for (const role of ['student','teacher','admin','unknown']) {
      if(role==='unknown') {
        await page.goto(base+forgot+'?role=unknown')
        await check()
        await record('unknown',initial)
        assert.equal(await page.locator('nav [aria-current=page]').innerText(),'通用')
        continue
      }
      await page.locator('nav a[href$="'+role+'"]').focus()
      await page.keyboard.press('Enter')
      await page.waitForURL('**?role='+role)
      await check()
      const body = await page.locator('main').innerText()
      assert(body.includes({student:'联系任课教师或院系教务',teacher:'联系所在院系教务',admin:'不能重置当前登录账号'}[role]))
      if(role==='teacher') assert(!body.includes('联系任课教师'))
      await record(role,[])
      if(!account || role==='teacher') await shot(role)
    }
    await page.locator('summary').first().focus()
    await page.keyboard.press('Enter')
    await page.locator('details[open]').waitFor()
    await check()
    await shot('faq')
    await page.locator('.guide-link[href="/register"]').click()
    await page.locator('#account-open-title').waitFor()
    await page.locator('.guide-link[href="/forgot-password"]').click()
    await page.locator('#forgot-password-title').waitFor()
    await record('FAQ and links',[])
    await page.locator('.guide-btn').click()
    await page.waitForURL(url => url.pathname === (account?'/student':'/login'))
    await record('return')
  } finally { await page.close() }
}
try {
  await scenario('guest',375,'light')
  await scenario('guest-dark',390,'dark')
  await scenario('signed',1366,'light','student_a')
  await scenario('forced',390,'dark','guide_forced_1229')
  assert.deepEqual(errors,[])
  writeFileSync(dir+'/results.json',JSON.stringify({edge:browser.version(),records,errors},null,2))
} finally { await browser.close() }
