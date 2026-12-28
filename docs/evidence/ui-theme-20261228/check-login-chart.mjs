import { createRequire } from 'node:module'
import path from 'node:path'
const root='C:/Users/ASUS/Desktop/Health Check'
const require=createRequire(path.join(root,'tests/e2e/package.json'))
const { chromium }=require('playwright-core')
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,args:['--no-sandbox']})
const out={}
const errors=[]
const ctx=await browser.newContext({viewport:{width:1440,height:1000},colorScheme:'dark',locale:'zh-CN'})
const page=await ctx.newPage()
page.on('pageerror',e=>errors.push(e.message))
page.on('console',m=>{if(m.type()==='error'&&!/status of (401|403|409)/.test(m.text())) errors.push(m.text().slice(0,160))})
await page.goto('http://127.0.0.1:5173/login',{waitUntil:'networkidle'})
await page.waitForTimeout(500)
out.loginDark=await page.evaluate(()=>{
  const card=document.querySelector('.login-card')||document.querySelector('.login-panel')||document.querySelector('.hc-card')
  const input=document.querySelector('.el-input__wrapper')
  return {htmlClass:document.documentElement.className,bodyBg:getComputedStyle(document.body).backgroundColor,cardBg:card?getComputedStyle(card).backgroundColor:null,inputBg:input?getComputedStyle(input).backgroundColor:null,themeColor:document.querySelector('meta[name="theme-color"]')?.getAttribute('content'),brandColor:getComputedStyle(document.querySelector('.brand')||document.body).color}
})
await page.screenshot({path:path.join(root,'.runtime/ui-theme-verify/login-dark.png')})
await page.locator('.account',{hasText:'admin'}).first().click()
await page.locator('.login-submit').click()
await page.waitForURL(u=>!u.pathname.startsWith('/login'))
await page.waitForTimeout(500)
await page.goto('http://127.0.0.1:5173/admin/analytics',{waitUntil:'networkidle'})
await page.waitForTimeout(1300)
const canvasInfo=async()=>page.evaluate(()=>{const c=document.querySelector('.echart canvas'); if(!c) return null; const ctx=c.getContext('2d'); const s=document.createElement('canvas'); s.width=c.width; s.height=c.height; s.getContext('2d').drawImage(c,0,0); const d=s.getContext('2d').getImageData(0,0,Math.min(80,c.width),Math.min(80,c.height)).data; let nonWhite=0; for(let i=0;i<d.length;i+=4){ if(d[i]<245||d[i+1]<245||d[i+2]<245) nonWhite++ } return {w:c.width,h:c.height,nonWhite}})
out.chartBefore=await canvasInfo()
await page.screenshot({path:path.join(root,'.runtime/ui-theme-verify/analytics-dark.png')})
await page.locator('.topbar__theme').click()
await page.waitForTimeout(900)
out.afterToggleToLight={htmlClass:await page.evaluate(()=>document.documentElement.className),chart:await canvasInfo(),themeLabel:await page.locator('.topbar__theme').getAttribute('aria-label')}
await page.screenshot({path:path.join(root,'.runtime/ui-theme-verify/analytics-light.png')})
await page.locator('.topbar__theme').click()
await page.waitForTimeout(900)
out.afterToggleBackDark={htmlClass:await page.evaluate(()=>document.documentElement.className),chart:await canvasInfo(),themeLabel:await page.locator('.topbar__theme').getAttribute('aria-label')}
out.errors=errors
console.log(JSON.stringify(out,null,2))
await browser.close()
