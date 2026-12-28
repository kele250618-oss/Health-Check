import { createRequire } from 'node:module'
import path from 'node:path'
const root='C:/Users/ASUS/Desktop/Health Check'
const require=createRequire(path.join(root,'tests/e2e/package.json'))
const { chromium }=require('playwright-core')
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,args:['--no-sandbox']})
for (const vp of [{width:1440,height:900},{width:390,height:844}]) {
  const ctx=await browser.newContext({viewport:vp,locale:'zh-CN'})
  const page=await ctx.newPage()
  await page.goto('http://127.0.0.1:5173/login',{waitUntil:'networkidle'})
  await page.locator('.account',{hasText:'admin'}).first().click(); await page.locator('.login-submit').click(); await page.waitForURL(u=>!u.pathname.startsWith('/login')); await page.waitForTimeout(400)
  await page.goto('http://127.0.0.1:5173/admin/rules',{waitUntil:'networkidle'}); await page.waitForTimeout(700)
  console.log(vp.width, await page.evaluate(()=>{const h=document.querySelector('.page-head h1'); const row=document.querySelector('.page-head__title-row'); const b=document.querySelector('.page-head__title-row .constraint-badge'); const r=(e)=>{const x=e.getBoundingClientRect(); return {x:Math.round(x.x),y:Math.round(x.y),w:Math.round(x.width),h:Math.round(x.height)}}; return {h1:h.textContent.trim(),h1Rect:r(h),row:r(row),badge:b?r(b):null,inH1:!!h.querySelector('.constraint-badge'),overflow:document.documentElement.scrollWidth-innerWidth}}))
  await page.screenshot({path:path.join(root,'.runtime/admin-items-check',`rules-${vp.width}.png`)})
  await ctx.close()
}
await browser.close()
