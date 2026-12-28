import { createRequire } from 'node:module'
import path from 'node:path'
const root='C:/Users/ASUS/Desktop/Health Check'
const require=createRequire(path.join(root,'tests/e2e/package.json'))
const { chromium }=require('playwright-core')
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,args:['--no-sandbox'],ignoreDefaultArgs:['--hide-scrollbars']})
const ctx=await browser.newContext({viewport:{width:1280,height:1000},locale:'zh-CN'})
const page=await ctx.newPage()
await page.goto('http://127.0.0.1:5173/login',{waitUntil:'networkidle'})
await page.locator('.account',{hasText:'admin'}).first().click(); await page.locator('.login-submit').click(); await page.waitForURL(u=>!u.pathname.startsWith('/login')); await page.waitForTimeout(300)
await page.goto('http://127.0.0.1:5173/admin/items',{waitUntil:'networkidle'}); await page.waitForTimeout(800)
await page.evaluate(()=>window.scrollTo(0,180)); await page.waitForTimeout(400)
await page.mouse.move(700,500); await page.waitForTimeout(200)
const info=await page.evaluate(()=>{const s=document.querySelector('.table-shell'); const b=s.getBoundingClientRect(); return {top:Math.round(b.top),bottom:Math.round(b.bottom),left:Math.round(b.left),right:Math.round(b.right),offsetH:s.offsetHeight,clientH:s.clientHeight,scrollW:s.scrollWidth,clientW:s.clientWidth,winY:window.scrollY}})
console.log('info', JSON.stringify(info))
await page.screenshot({path:path.join(root,'.runtime/admin-items-scroll/scrollbar-drag-before.png')})
// attempt drag scrollbar horizontally
const y = info.bottom - 5
const x1 = info.right - 80
const x2 = info.right - 300
await page.mouse.move(x1, y); await page.waitForTimeout(150); await page.mouse.down(); await page.mouse.move(x2, y, {steps:12}); await page.mouse.up(); await page.waitForTimeout(350)
console.log('afterDrag', JSON.stringify(await page.evaluate(()=>{const s=document.querySelector('.table-shell'); return {scrollLeft:s.scrollLeft,scrollW:s.scrollWidth,clientW:s.clientWidth}})))
await page.screenshot({path:path.join(root,'.runtime/admin-items-scroll/scrollbar-drag-after.png')})
await browser.close()
